import { useForm, useStore } from '@tanstack/react-form'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BellRingIcon, XIcon } from 'lucide-react'
import { useState, useSyncExternalStore } from 'react'

import { AppsSettings } from '@/components/apps-settings'
import { DatabaseSettings } from '@/components/database-settings'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/responsive-dialog'
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@/components/ui/input-group'
import { Spinner } from '@/components/ui/spinner'
import { toast } from '@/components/ui/toast'
import { SETTINGS, SETTING_KEYS } from '@/lib/settings'
import type { SettingKey, SettingsInput, SettingsView } from '@/lib/settings'
import { assistantEnabledQueryOptions } from '@/server/assistant.functions'
import {
  settingsQueryOptions,
  testReminder,
  updateSettings,
} from '@/server/settings.functions'
import { voiceEnabledQueryOptions } from '@/server/transcribe.functions'
import { DEFAULT_AUDIO_MODEL, DEFAULT_WHISPER_MODEL } from '@/lib/voice'
import { ASSISTANT_NAME } from '@/lib/assistant'
import { submitOnModEnter } from '@/lib/submit-shortcut'
import { Hint } from '@/components/hint'
import {
  SPEECH_RATE,
  previewSpeech,
  setSpeakAnswers,
  setSpeechRate,
  speakAnswers,
  speechRate,
  speechSupported,
  subscribeSpeakAnswers,
} from '@/lib/speech'
import { Slider } from '@/components/ui/slider'

/** The settings shown as a select. */
const SELECTS = { LLM_PROVIDER: true, VOICE_MESSAGES: true } as const

const GROUPS: Array<{
  legend: string
  description: string
  keys: Array<SettingKey>
}> = [
  {
    legend: `${ASSISTANT_NAME} (AI assistant)`,
    description: `The “Ask ${ASSISTANT_NAME}…” field and Chat. Needs an API key: from openrouter.ai (or any OpenAI-compatible API), or from Anthropic (console.anthropic.com). Only what you ask it, and what it looks up to answer, is sent.`,
    keys: ['LLM_PROVIDER', 'LLM_API_KEY', 'LLM_BASE_URL', 'LLM_MODEL'],
  },
  {
    legend: 'Voice messages',
    description: `The mic records what you say and sends it to ${ASSISTANT_NAME} as your message. The recording is turned into text first (and never kept). Leave the key and URL empty to use the OpenRouter key above with an audio model (the model field shows which), or give a Whisper-style speech-to-text API: OpenAI, Groq (https://api.groq.com/openai/v1, whisper-large-v3-turbo) or one on your own machine. Off, or without either, the mic uses the browser's dictation instead.`,
    keys: [
      'VOICE_MESSAGES',
      'TRANSCRIBE_API_KEY',
      'TRANSCRIBE_BASE_URL',
      'TRANSCRIBE_MODEL',
    ],
  },
  {
    legend: 'Phone reminders',
    description:
      'Due tasks are pushed through ntfy: install the ntfy app and subscribe to the same topic. On ntfy.sh anyone who knows the topic can read it, so make it long and random.',
    keys: ['NTFY_TOPIC', 'NTFY_URL', 'NTFY_TOKEN', 'PUBLIC_URL'],
  },
]

/**
 * Settings… (every app's ⋮ menu): the database in use (its own section and
 * actions, outside the form), the assistant's LLM and the ntfy reminder
 * target, stored in the local database. An empty field falls back to the env var /
 * default. Secrets are write-only: leave them empty to keep what's saved.
 */
export function SettingsDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const settings = useQuery({ ...settingsQueryOptions, enabled: open })
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription>
            Optional extras. Saved on this server; everything works without
            them.
          </DialogDescription>
        </DialogHeader>
        <DatabaseSettings />
        <AppsSettings />
        {settings.data ? (
          <SettingsForm
            // Fresh form state each time it opens with new data.
            key={settings.dataUpdatedAt}
            view={settings.data}
            onDone={() => onOpenChange(false)}
          />
        ) : settings.error ? (
          <p className="text-sm text-destructive">{settings.error.message}</p>
        ) : (
          <div className="flex justify-center py-8">
            <Spinner />
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

function SettingsForm({
  view,
  onDone,
}: {
  view: SettingsView
  onDone: () => void
}) {
  const queryClient = useQueryClient()
  // Saved secrets the user asked to remove.
  const [removed, setRemoved] = useState<ReadonlySet<SettingKey>>(new Set())

  const save = useMutation({
    mutationFn: (data: SettingsInput) => updateSettings({ data }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries(settingsQueryOptions),
        queryClient.invalidateQueries(assistantEnabledQueryOptions),
        queryClient.invalidateQueries(voiceEnabledQueryOptions),
      ])
      toast.add({ title: 'Settings saved', type: 'success' })
      onDone()
    },
    onError: (error) =>
      toast.add({
        title: "Couldn't save settings",
        description: error.message,
        type: 'error',
      }),
  })

  const test = useMutation({
    mutationFn: () => testReminder(),
    onSuccess: () =>
      toast.add({
        title: 'Test reminder sent',
        description: 'It should be on your phone now.',
        type: 'success',
      }),
    onError: (error) =>
      toast.add({
        title: "Couldn't send a reminder",
        description: error.message,
        type: 'error',
      }),
  })

  const form = useForm({
    // Only saved values; env values show as placeholders. Secrets start
    // empty (= keep).
    defaultValues: Object.fromEntries(
      SETTING_KEYS.map((key) => [
        key,
        !SETTINGS[key].secret && view[key].source === 'saved'
          ? view[key].value
          : '',
      ]),
    ) as Record<SettingKey, string>,
    onSubmit: ({ value }) => {
      const data: SettingsInput = {}
      for (const key of SETTING_KEYS) {
        if (!SETTINGS[key].secret) data[key] = value[key]
        else if (removed.has(key)) data[key] = ''
        else if (value[key].trim()) data[key] = value[key]
      }
      return save.mutateAsync(data)
    },
  })

  const values = useStore(form.store, (state) => state.values)
  /** A select's option in effect: picked (or saved), else from the env,
   * else the first. */
  const selected = (key: 'LLM_PROVIDER' | 'VOICE_MESSAGES') =>
    values[key] ||
    (view[key].source === 'env' ? view[key].value : '') ||
    SETTINGS[key].options[0].value
  // The provider changes the hints and hides the base URL for Anthropic.
  const provider = selected('LLM_PROVIDER')
  const anthropic = provider === 'anthropic'
  // Voice messages off: the mic dictates, so the transcriber's fields go.
  const voiceOff = selected('VOICE_MESSAGES') === 'off'
  /** Whether a value is in effect for `key` (typed, else saved / env and
   * not being removed). */
  const isSet = (key: SettingKey) =>
    !!values[key].trim() ||
    (view[key].source !== null &&
      !removed.has(key) &&
      (SETTINGS[key].secret || !!view[key].value))
  // The transcriber's model when the field is empty: a speech-to-text
  // API's when one is given, else the OpenRouter audio model.
  const whisper = isSet('TRANSCRIBE_API_KEY') || isSet('TRANSCRIBE_BASE_URL')
  const hint = (key: SettingKey) =>
    anthropic && key === 'LLM_MODEL'
      ? 'claude-opus-5-5'
      : anthropic && key === 'LLM_API_KEY'
        ? 'sk-ant-…'
        : key === 'TRANSCRIBE_MODEL'
          ? whisper
            ? DEFAULT_WHISPER_MODEL
            : DEFAULT_AUDIO_MODEL
          : SETTINGS[key].placeholder

  return (
    <form
      noValidate
      autoComplete="off"
      onSubmit={(e) => {
        e.preventDefault()
        void form.handleSubmit()
      }}
      // Ctrl+Enter saves from any field.
      onKeyDownCapture={submitOnModEnter(() => void form.handleSubmit())}
      className="flex flex-col gap-6"
    >
      {GROUPS.map((group) => (
        <FieldSet key={group.legend}>
          <FieldLegend>{group.legend}</FieldLegend>
          <FieldDescription>{group.description}</FieldDescription>
          <FieldGroup>
            {group.keys.map((key) => (
              <form.Field
                key={key}
                name={key}
                children={(field) => {
                  const meta = SETTINGS[key]
                  const current = view[key]
                  const id = `setting-${key}`
                  if (key === 'LLM_BASE_URL' && anthropic) return null
                  if (voiceOff && key.startsWith('TRANSCRIBE_')) return null
                  if ('options' in meta) {
                    return (
                      <Field>
                        <FieldLabel htmlFor={id}>{meta.label}</FieldLabel>
                        <Select
                          items={meta.options}
                          value={selected(key as keyof typeof SELECTS)}
                          onValueChange={(value) =>
                            field.handleChange(value ?? '')
                          }
                        >
                          <SelectTrigger id={id} className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectGroup>
                              {meta.options.map((option) => (
                                <SelectItem
                                  key={option.value}
                                  value={option.value}
                                >
                                  {option.label}
                                </SelectItem>
                              ))}
                            </SelectGroup>
                          </SelectContent>
                        </Select>
                      </Field>
                    )
                  }
                  if (!meta.secret) {
                    return (
                      <Field>
                        <FieldLabel htmlFor={id}>{meta.label}</FieldLabel>
                        <Input
                          id={id}
                          value={field.state.value}
                          placeholder={
                            current.source === 'env' ? current.value : hint(key)
                          }
                          onBlur={field.handleBlur}
                          onChange={(e) => field.handleChange(e.target.value)}
                        />
                        {current.source === 'env' && !field.state.value && (
                          <FieldDescription>
                            From the server’s environment. Type a value to
                            override it.
                          </FieldDescription>
                        )}
                      </Field>
                    )
                  }
                  const isRemoved = removed.has(key)
                  const saved = current.source !== null && !isRemoved
                  return (
                    <Field>
                      <FieldLabel htmlFor={id}>{meta.label}</FieldLabel>
                      <InputGroup>
                        <InputGroupInput
                          id={id}
                          type="password"
                          autoComplete="new-password"
                          value={field.state.value}
                          placeholder={
                            saved
                              ? `•••• ${current.hint ?? ''} (saved, type to replace)`
                              : hint(key)
                          }
                          onBlur={field.handleBlur}
                          onChange={(e) => {
                            field.handleChange(e.target.value)
                            if (isRemoved) {
                              setRemoved((prev) => {
                                const next = new Set(prev)
                                next.delete(key)
                                return next
                              })
                            }
                          }}
                        />
                        {current.source === 'saved' && !isRemoved && (
                          <InputGroupAddon align="inline-end">
                            <Hint label={'Remove'}>
                              <InputGroupButton
                                size="icon-xs"
                                aria-label={`Remove the saved ${meta.label}`}
                                onClick={() => {
                                  field.handleChange('')
                                  setRemoved((prev) => new Set(prev).add(key))
                                }}
                              >
                                <XIcon />
                              </InputGroupButton>
                            </Hint>
                          </InputGroupAddon>
                        )}
                      </InputGroup>
                      {isRemoved ? (
                        <FieldDescription>
                          Removed when you save.
                        </FieldDescription>
                      ) : current.source === 'env' ? (
                        <FieldDescription>
                          Set in the server’s environment. Type a value to
                          override it.
                        </FieldDescription>
                      ) : null}
                    </Field>
                  )
                }}
              />
            ))}
            {group.keys.includes('VOICE_MESSAGES') && <SpeakAnswersField />}
          </FieldGroup>
          {group.keys.includes('NTFY_TOPIC') && (
            <div>
              <Button
                type="button"
                variant="outline"
                disabled={test.isPending || view.NTFY_TOPIC.source === null}
                onClick={() => test.mutate()}
              >
                {test.isPending ? (
                  <Spinner data-icon="inline-start" />
                ) : (
                  <BellRingIcon data-icon="inline-start" />
                )}
                Send test reminder
              </Button>
            </div>
          )}
        </FieldSet>
      ))}
      <DialogFooter>
        <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
        <form.Subscribe
          selector={(state) => state.isSubmitting}
          children={(isSubmitting) => (
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting && <Spinner data-icon="inline-start" />}
              Save
            </Button>
          )}
        />
      </DialogFooter>
    </form>
  )
}

const SPEAK_OPTIONS = [
  { value: 'on', label: 'On: answers to what you said are read aloud' },
  { value: 'off', label: 'Off: answers are only shown' },
]

/**
 * "Read answers aloud": per browser (not saved on the server, since it's
 * about whether this device talks), so it applies at once, without Save.
 */
function SpeakAnswersField() {
  const on = useSyncExternalStore(
    subscribeSpeakAnswers,
    speakAnswers,
    () => false,
  )
  const rate = useSyncExternalStore(
    subscribeSpeakAnswers,
    speechRate,
    () => SPEECH_RATE.default,
  )
  if (!speechSupported()) return null
  return (
    <>
      <Field>
        <FieldLabel htmlFor="setting-speak-answers">
          Read answers aloud
        </FieldLabel>
        <Select
          items={SPEAK_OPTIONS}
          value={on ? 'on' : 'off'}
          onValueChange={(value) => setSpeakAnswers(value === 'on')}
        >
          <SelectTrigger id="setting-speak-answers" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {SPEAK_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        <FieldDescription>
          Only when you asked by voice (a voice message or dictation), with this
          browser&rsquo;s own voice. Set per device; Esc stops it.
        </FieldDescription>
      </Field>
      {on && (
        <Field>
          <div className="flex items-center justify-between gap-2">
            <FieldLabel id="setting-speech-rate">Reading speed</FieldLabel>
            <span className="text-sm text-muted-foreground tabular-nums">
              {rate.toFixed(1)}×
            </span>
          </div>
          <Slider
            aria-labelledby="setting-speech-rate"
            min={SPEECH_RATE.min}
            max={SPEECH_RATE.max}
            step={SPEECH_RATE.step}
            // An array: the shadcn wrapper draws one thumb per value.
            value={[rate]}
            onValueChange={(value) =>
              setSpeechRate(Array.isArray(value) ? value[0] : value)
            }
            // Let go (or a key): a sample at the new speed.
            onValueCommitted={() => previewSpeech()}
          />
          <FieldDescription>
            1× is the voice&rsquo;s normal pace. Moving it plays a sample.
          </FieldDescription>
        </Field>
      )}
    </>
  )
}
