import { and, asc, desc, eq, inArray, isNull, lt, sql } from 'drizzle-orm'

import { db } from '@/db'
import { chatConversations, chatMessages } from '@/db/schema'
import type { ChatMessage } from '@/db/schema'
import { UNSORTED_FOLDER } from '@/lib/assistant'
import {
  FILES_ONLY_TEXT,
  attachmentMeta,
  attachmentNames,
  parseAttachments,
} from '@/lib/attachments'
import type { AttachmentMeta } from '@/lib/attachments'
import { chatCutoff } from '@/lib/chat'
import type { ChatInput, ChatStreamEvent, ChatTurnResult } from '@/lib/chat'
import { runAgent } from './agent.server'
import type { AgentRun } from './agent.server'
import { APP_PROMPT } from './prompts.server'
import { describe } from './assistant-actions.server'
import { ensureTopFolder as ensureNoteFolder, insertNote } from './notes.server'
import { logRequest } from './assistant-log.server'
import { undoableRuns } from './changes.server'
import { currentModel, datePrompt } from './llm.server'
import type { Turn } from './llm.server'

// Server-only: the Chat app. Each message runs the assistant's tool loop
// (agent.server.ts) with the conversation so far; it can look things up,
// create, edit and delete (all undoable per turn). Conversations and
// messages are saved; every turn is logged in the assistant history with its
// cost. Only import from chat.functions.ts.

/** Earlier messages sent along for context. */
const HISTORY_MESSAGES = 30

function systemPrompt(now: string, timeZone: string) {
  return [
    "You are the assistant inside the user's personal app, in a chat.",
    APP_PROMPT,
    'Read an item before quoting or summarising it.',
    datePrompt(now, timeZone),
    "Answer briefly, in the user's language, in clean markdown that reads well at a glance: short paragraphs, bullet or numbered lists for several points or steps, **bold** for the key fact or figure, a table (GFM, with a header row; amounts right-aligned) when several things share the same details (entries, tasks with dates, a comparison), `###` headings only to split a long answer, code in fenced blocks. No heading or preamble on a short answer, no emoji walls. When you mention a stored item, give its title (and folder if it helps). After changing things, say what you changed.",
  ].join('\n')
}

/** The saved messages of a conversation, oldest first, each with whether
 * its changes can still be undone. */
export async function loadMessages(conversationId: number) {
  const rows = await db
    .select()
    .from(chatMessages)
    .where(eq(chatMessages.conversationId, conversationId))
    .orderBy(asc(chatMessages.createdAt), asc(chatMessages.id))
  const undoable = await undoableRuns(rows.map((m) => m.runId))
  return rows.map((m) => ({
    ...m,
    undoable: m.runId !== null && undoable.has(m.runId),
  }))
}

// Conversations idle for `CHAT_TTL_DAYS` (since their last message) go,
// messages first (no cascades). Pinned ones stay.
async function purgeOldConversations() {
  const old = await db
    .select({ id: chatConversations.id })
    .from(chatConversations)
    .where(
      and(
        lt(chatConversations.updatedAt, chatCutoff()),
        isNull(chatConversations.pinnedAt),
      ),
    )
  if (old.length === 0) return
  const ids = old.map((c) => c.id)
  await db.transaction(async (tx) => {
    await tx
      .delete(chatMessages)
      .where(inArray(chatMessages.conversationId, ids))
    await tx.delete(chatConversations).where(inArray(chatConversations.id, ids))
  })
}

/** Pinned conversations first, then the rest; latest active first in each. */
export async function listConversations() {
  await purgeOldConversations()
  return db
    .select()
    .from(chatConversations)
    .orderBy(
      sql`${chatConversations.pinnedAt} is null`,
      desc(chatConversations.updatedAt),
      desc(chatConversations.id),
    )
}

/** Pins / unpins a conversation. Keeps `updatedAt` (its last message), which
 * is what the week-long expiry counts from. */
export async function pinConversation(id: number, pinned: boolean) {
  await db
    .update(chatConversations)
    .set({
      pinnedAt: pinned ? new Date() : null,
      updatedAt: sql`${chatConversations.updatedAt}`,
    })
    .where(eq(chatConversations.id, id))
}

export async function removeConversation(id: number) {
  await db.transaction(async (tx) => {
    await tx.delete(chatMessages).where(eq(chatMessages.conversationId, id))
    await tx.delete(chatConversations).where(eq(chatConversations.id, id))
  })
}

/**
 * Saves an answer as a note (Notes' "Unsorted" folder): titled after its
 * first heading (taken out of the text), else the question it answered.
 */
export async function answerToNote(messageId: number) {
  const message = (
    await db.select().from(chatMessages).where(eq(chatMessages.id, messageId))
  ).at(0)
  if (!message || message.role !== 'assistant' || message.error) {
    throw new Error('That answer is gone')
  }
  let body = message.content.trim()
  let title = ''
  const heading = /^#{1,6}\s+(.+?)\s*#*\s*$/m.exec(body)
  if (heading && body.startsWith(heading[0])) {
    title = heading[1]
    body = body.slice(heading[0].length).trim()
  } else {
    title = titleFrom((await questionBefore(message)) ?? '')
  }
  const folderId = await ensureNoteFolder(UNSORTED_FOLDER)
  const { id } = await insertNote({
    title: title.slice(0, 255),
    body,
    folderId,
  })
  return { id, title, folder: UNSORTED_FOLDER }
}

/** The user's message an answer replied to (the one right before it). */
async function questionBefore(message: ChatMessage) {
  const rows = await db
    .select()
    .from(chatMessages)
    .where(eq(chatMessages.conversationId, message.conversationId))
    .orderBy(asc(chatMessages.createdAt), asc(chatMessages.id))
  const index = rows.findIndex((m) => m.id === message.id)
  return rows
    .slice(0, Math.max(index, 0))
    .reverse()
    .find((m) => m.role === 'user')?.content
}

/** The conversation's title: the start of its first message. */
function titleFrom(text: string) {
  const line = text.trim().split('\n')[0]
  return line.length > 60 ? `${line.slice(0, 57)}…` : line
}

/** An earlier message as the model sees it: the files it came with were
 * only sent that once, so it's told they're gone. */
function withEarlierFiles(text: string, attachments: string | null) {
  const files = parseAttachments(attachments)
  if (!files.length) return text
  return `${text || '(Just files.)'}
[Attached then: ${attachmentNames(files)}. Not available any more: ask the user to attach them again if you need them.]`
}

/** What the history shows for a message with files. */
export function logText(text: string, files: Array<AttachmentMeta>) {
  if (!files.length) return text
  return `${text ? `${text} ` : ''}[attached: ${attachmentNames(files)}]`
}

/** A history line for a turn's changes. */
function changesLine(changed: ChatTurnResult['result']['changed']) {
  return changed
    .map(
      (c) =>
        `${c.op === 'delete' ? 'Deleted' : c.op === 'create' ? 'Created' : 'Changed'}: ${c.label}`,
    )
    .join('\n')
}

/**
 * Saves a turn: the user's message and the run's answer (or its error) with
 * what it created / found / changed and its run id, starting a conversation
 * when `conversationId` is null. Also used by Ask Jarvis, so every request
 * can be seen (and carried on) in Chat.
 */
export async function saveTurn(
  conversationId: number | null,
  text: string,
  run: AgentRun,
  /** The files sent with the message: only their names are kept. */
  attachments: Array<AttachmentMeta> = [],
) {
  if (conversationId === null) {
    const [row] = await db
      .insert(chatConversations)
      .values({ title: titleFrom(text || attachmentNames(attachments)) })
      .returning({ id: chatConversations.id })
    conversationId = row.id
  }
  await db.insert(chatMessages).values({
    conversationId,
    role: 'user',
    content: text,
    attachments: attachments.length ? JSON.stringify(attachments) : null,
  })

  const { result, error } = run
  const answer = run.answer || describe(result) || 'Done.'
  const runId = result.runId ?? null
  const hasActions =
    result.created.length || result.found.length || result.changed.length
  const [message] = await db
    .insert(chatMessages)
    .values({
      conversationId,
      role: 'assistant',
      content: error ?? answer,
      actions: hasActions ? JSON.stringify(result) : null,
      error: error !== null,
      runId,
    })
    .returning()
  await db
    .update(chatConversations)
    .set({ updatedAt: new Date() })
    .where(eq(chatConversations.id, conversationId))
  return { message }
}

/**
 * Sends a message: saves it (starting a conversation if needed), runs the
 * tool loop and saves the answer (or the error) with what was created /
 * found / changed and the run id for Undo. Every turn is logged with its
 * cost.
 */
export async function sendMessage(
  input: ChatInput,
  /** Streams the turn as it runs (see `/api/chat`). */
  onEvent?: (event: ChatStreamEvent) => void,
  /** Aborted when the user cancels: nothing is saved (it throws). */
  signal?: AbortSignal,
): Promise<ChatTurnResult> {
  const started = Date.now()

  let conversationId = input.conversationId
  if (conversationId !== null) {
    const exists = (
      await db
        .select({ id: chatConversations.id })
        .from(chatConversations)
        .where(eq(chatConversations.id, conversationId))
    ).at(0)
    if (!exists) throw new Error('Conversation not found')
  }

  const earlier =
    conversationId === null
      ? []
      : (await loadMessages(conversationId))
          .filter((m) => !m.error)
          .slice(-HISTORY_MESSAGES)
  const turns: Array<Turn> = [
    ...earlier.map((m): Turn =>
      m.role === 'user'
        ? { role: 'user', text: withEarlierFiles(m.content, m.attachments) }
        : { role: 'assistant', text: m.content, calls: [] },
    ),
    {
      role: 'user',
      text: input.text || FILES_ONLY_TEXT,
      attachments: input.attachments,
    },
  ]

  // Throws only when there's no API key: nothing is saved then.
  const run = await runAgent({
    system: systemPrompt(input.now, input.timeZone),
    turns,
    timeZone: input.timeZone,
    webSearch: input.webSearch,
    onEvent,
    signal,
  })

  const files = attachmentMeta(input.attachments)
  const { message } = await saveTurn(conversationId, input.text, run, files)
  conversationId = message.conversationId
  const { result, error } = run
  const done = describe(result)
  const answer = run.answer || done || 'Done.'
  const runId = result.runId ?? null

  const model = run.usage ?? (await currentModel())
  await logRequest({
    text: logText(input.text, files),
    source: 'chat',
    provider: model?.provider ?? '',
    model: model?.model ?? '',
    inputTokens: run.usage?.inputTokens ?? null,
    outputTokens: run.usage?.outputTokens ?? null,
    costUsd: run.usage?.costUsd ?? null,
    ok: error === null,
    result: [error ?? answer.slice(0, 300), done, changesLine(result.changed)]
      .filter(Boolean)
      .join('\n'),
    durationMs: Date.now() - started,
    runId,
  })

  return {
    conversationId,
    message: { ...message, undoable: runId !== null },
    result,
  }
}
