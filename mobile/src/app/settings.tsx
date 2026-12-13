/**
 * Settings (the web app's Settings dialog): the databases, importing what
 * the web app exported, the assistant and the reminder settings, the theme.
 * Secrets are write-only here too: only their last 4 characters show.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import * as DocumentPicker from 'expo-document-picker'
import { File } from 'expo-file-system'
import { router } from 'expo-router'
import { useState } from 'react'
import type { ComponentProps } from 'react'
import { Pressable, ScrollView, StyleSheet, View } from 'react-native'

import { ASSISTANT_NAME } from '@/lib/assistant'
import { SETTINGS, SETTING_KEYS, settingsFile } from '@/lib/settings'
import type { SettingKey, SettingsInput, SettingsView } from '@/lib/settings'
import { assistantEnabledQueryOptions } from '@/server/assistant.functions'
import {
  settingsQueryOptions,
  testReminder,
  updateSettings,
} from '@/server/settings.functions'
import { confirmDelete } from '~/components/tree'
import { APP_VERSION } from '~/lib/config'
import { connectionQueryOptions } from '~/lib/connection'
import {
  addDatabase,
  databasesQueryOptions,
  editDatabase,
  hostOf,
  removeDatabase,
  selectDatabase,
} from '~/lib/databases'
import type { RemoteDatabase } from '~/db'
import { importSettingsFile } from '~/lib/settings-store'
import { useRefreshAll } from '~/lib/use-action'
import { Select, Sheet, useMenu, useToast } from '~/ui/overlays'
import {
  Badge,
  Button,
  Card,
  Field,
  Input,
  Segmented,
  SectionTitle,
  Separator,
  Spinner,
  Text,
} from '~/ui/primitives'
import { useTheme } from '~/ui/theme'
import type { ThemePref } from '~/ui/theme'

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))

export default function SettingsScreen() {
  const { c, pref, setPref } = useTheme()
  const settings = useQuery(settingsQueryOptions)
  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.page}
      keyboardShouldPersistTaps="handled"
    >
      <Databases />
      <ImportSettings />
      {settings.data ? (
        <SettingsForm key={settings.dataUpdatedAt} view={settings.data} />
      ) : (
        <Spinner />
      )}
      <SectionTitle>Theme</SectionTitle>
      <Segmented<ThemePref>
        value={pref}
        onChange={setPref}
        options={[
          { value: 'light', label: 'Light', icon: 'sun' },
          { value: 'dark', label: 'Dark', icon: 'moon' },
          { value: 'system', label: 'System', icon: 'smartphone' },
        ]}
      />
      <SectionTitle>{ASSISTANT_NAME}</SectionTitle>
      <Button
        variant="outline"
        icon="clock"
        onPress={() => router.push('/history')}
      >
        Assistant history
      </Button>
      <Text variant="small" style={{ textAlign: 'center', marginTop: 16 }}>
        Version {APP_VERSION}
      </Text>
    </ScrollView>
  )
}

function Databases() {
  const { c } = useTheme()
  const openMenu = useMenu()
  const toast = useToast()
  const refreshAll = useRefreshAll()
  const queryClient = useQueryClient()
  const list = useQuery(databasesQueryOptions)
  const connection = useQuery(connectionQueryOptions)
  const [editing, setEditing] = useState<RemoteDatabase | 'new' | null>(null)

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ['settings'] })
    await refreshAll()
  }

  async function switchTo(db: RemoteDatabase) {
    await selectDatabase(db.id)
    await refresh()
    toast({ title: `Using ${db.name}`, type: 'success' })
  }

  return (
    <>
      <SectionTitle>Database</SectionTitle>
      <Text variant="muted">
        Your data lives in a Turso database the web app uses too. Pick the one
        to use here; each holds its own data.
      </Text>
      <Card style={{ padding: 0, gap: 0 }}>
        {list.data?.databases.length === 0 && (
          <Text variant="muted" style={{ padding: 14 }}>
            None yet.
          </Text>
        )}
        {list.data?.databases.map((db, i) => {
          const inUse = list.data.activeId === db.id
          return (
            <View key={db.id}>
              {i > 0 && <Separator />}
              <Pressable
                style={styles.dbRow}
                onPress={() =>
                  openMenu({
                    title: db.name,
                    items: [
                      ...(inUse
                        ? []
                        : [
                            {
                              label: 'Use',
                              icon: 'check-circle' as const,
                              onPress: () => void switchTo(db),
                            },
                          ]),
                      {
                        label: 'Edit',
                        icon: 'edit-2',
                        onPress: () => setEditing(db),
                      },
                      ...(inUse
                        ? []
                        : [
                            {
                              label: 'Remove',
                              icon: 'trash-2' as const,
                              destructive: true,
                              onPress: () =>
                                confirmDelete(
                                  `Remove ${db.name}?`,
                                  'Only from this phone: its data stays in Turso.',
                                  async () => {
                                    try {
                                      await removeDatabase(db.id)
                                      await refresh()
                                    } catch (e) {
                                      toast({
                                        title: "Couldn't remove it",
                                        description: errorText(e),
                                        type: 'error',
                                      })
                                    }
                                  },
                                ),
                            },
                          ]),
                    ],
                  })
                }
              >
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: '500' }}>{db.name}</Text>
                  <Text variant="small" numberOfLines={1}>
                    {hostOf(db.url)}
                  </Text>
                </View>
                {inUse &&
                  (connection.data?.state === 'error' ? (
                    <Badge color={c.destructive}>Unreachable</Badge>
                  ) : (
                    <Badge>In use</Badge>
                  ))}
              </Pressable>
            </View>
          )
        })}
      </Card>
      <Button variant="outline" icon="plus" onPress={() => setEditing('new')}>
        Add a database
      </Button>
      <DatabaseSheet
        editing={editing}
        onClose={() => setEditing(null)}
        onSaved={refresh}
      />
    </>
  )
}

function DatabaseSheet(props: ComponentProps<typeof DatabaseForm>) {
  return props.editing ? <DatabaseForm {...props} /> : null
}

function DatabaseForm({
  editing,
  onClose,
  onSaved,
}: {
  editing: RemoteDatabase | 'new' | null
  onClose: () => void
  onSaved: () => Promise<void>
}) {
  const existing = editing !== 'new' ? editing : null
  const [name, setName] = useState(existing?.name ?? '')
  const [url, setUrl] = useState(existing?.url ?? '')
  const [token, setToken] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function save() {
    setBusy(true)
    setError(null)
    try {
      if (existing) {
        await editDatabase(existing.id, { name, url, authToken: token })
      } else {
        await addDatabase({ name, url, authToken: token })
      }
      await onSaved()
      onClose()
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet
      open={editing !== null}
      onClose={onClose}
      title={existing ? `Edit ${existing.name}` : 'Add a database'}
      description="Turso: create a database, then copy its URL and a token (turso db show / turso db tokens create)."
      footer={
        <>
          <Button variant="outline" onPress={onClose}>
            Cancel
          </Button>
          <Button onPress={save} loading={busy} disabled={!url.trim()}>
            {existing ? 'Save' : 'Connect'}
          </Button>
        </>
      }
    >
      <Field label="Name">
        <Input value={name} onChangeText={setName} placeholder="Home" />
      </Field>
      <Field label="URL" error={error}>
        <Input
          value={url}
          onChangeText={setUrl}
          placeholder="libsql://name-you.turso.io"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          invalid={!!error}
        />
      </Field>
      <Field
        label="Token"
        hint={
          existing?.authToken
            ? `•••• ${existing.authToken.slice(-4)} saved: leave empty to keep it`
            : undefined
        }
      >
        <Input
          value={token}
          onChangeText={setToken}
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
        />
      </Field>
    </Sheet>
  )
}

function ImportSettings() {
  const toast = useToast()
  const refreshAll = useRefreshAll()
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)

  async function pick() {
    const picked = await DocumentPicker.getDocumentAsync({
      type: ['application/json', 'text/plain', '*/*'],
      copyToCacheDirectory: true,
    })
    if (picked.canceled) return
    setBusy(true)
    try {
      const text = await new File(picked.assets[0].uri).text()
      let json: unknown
      try {
        json = JSON.parse(text)
      } catch {
        throw new Error("That file isn't JSON")
      }
      const parsed = settingsFile.safeParse(json)
      if (!parsed.success) {
        throw new Error("That isn't a settings file exported by the web app")
      }
      await importSettingsFile(parsed.data)
      await queryClient.invalidateQueries({ queryKey: ['settings'] })
      await queryClient.invalidateQueries(assistantEnabledQueryOptions)
      await refreshAll()
      toast({
        title: 'Settings imported',
        description: 'You can delete the file now: it holds your keys.',
        type: 'success',
      })
    } catch (e) {
      toast({ title: "Couldn't import", description: errorText(e), type: 'error' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <SectionTitle>From the web app</SectionTitle>
      <Text variant="muted">
        In the web app: Settings → Export settings…, get the file onto this
        phone, then import it: the databases, {ASSISTANT_NAME}’s key and the
        reminder settings all come across.
      </Text>
      <Button variant="outline" icon="download" loading={busy} onPress={pick}>
        Import settings…
      </Button>
    </>
  )
}

const GROUPS: Array<{ title: string; description: string; keys: Array<SettingKey> }> =
  [
    {
      title: `${ASSISTANT_NAME} (AI assistant)`,
      description:
        'The Ask field and Chat. Needs an API key from openrouter.ai (or any OpenAI-compatible API) or Anthropic. Only what you ask, and what it looks up to answer, is sent.',
      keys: ['LLM_PROVIDER', 'LLM_API_KEY', 'LLM_BASE_URL', 'LLM_MODEL'],
    },
    {
      title: 'Phone reminders',
      description:
        'Reminders are pushed by the web app’s server (it checks every database each minute); these are kept here so they travel with an export, and for the test.',
      keys: ['NTFY_TOPIC', 'NTFY_URL', 'NTFY_TOKEN', 'PUBLIC_URL'],
    },
  ]

function SettingsForm({ view }: { view: SettingsView }) {
  const toast = useToast()
  const queryClient = useQueryClient()
  const [values, setValues] = useState<Record<SettingKey, string>>(
    () =>
      Object.fromEntries(
        SETTING_KEYS.map((key) => [
          key,
          SETTINGS[key].secret ? '' : view[key].value,
        ]),
      ) as Record<SettingKey, string>,
  )
  const [removed, setRemoved] = useState<ReadonlySet<SettingKey>>(new Set())
  const [busy, setBusy] = useState(false)
  const [testing, setTesting] = useState(false)
  const provider = values.LLM_PROVIDER || 'openai'
  const anthropic = provider === 'anthropic'

  async function save() {
    const data: SettingsInput = {}
    for (const key of SETTING_KEYS) {
      if (!SETTINGS[key].secret) data[key] = values[key]
      else if (removed.has(key)) data[key] = ''
      else if (values[key].trim()) data[key] = values[key]
    }
    setBusy(true)
    try {
      await updateSettings({ data })
      await queryClient.invalidateQueries(settingsQueryOptions)
      await queryClient.invalidateQueries(assistantEnabledQueryOptions)
      toast({ title: 'Settings saved', type: 'success' })
    } catch (e) {
      toast({ title: "Couldn't save", description: errorText(e), type: 'error' })
    } finally {
      setBusy(false)
    }
  }

  async function test() {
    setTesting(true)
    try {
      await testReminder()
      toast({ title: 'Test reminder sent', type: 'success' })
    } catch (e) {
      toast({
        title: "Couldn't send a reminder",
        description: errorText(e),
        type: 'error',
      })
    } finally {
      setTesting(false)
    }
  }

  const set = (key: SettingKey) => (value: string) =>
    setValues((v) => ({ ...v, [key]: value }))

  return (
    <>
      {GROUPS.map((group) => (
        <View key={group.title} style={{ gap: 12 }}>
          <SectionTitle>{group.title}</SectionTitle>
          <Text variant="muted">{group.description}</Text>
          {group.keys.map((key) => {
            const meta = SETTINGS[key]
            if (key === 'LLM_BASE_URL' && anthropic) return null
            if ('options' in meta) {
              return (
                <Field key={key} label={meta.label}>
                  <Select
                    title={meta.label}
                    value={provider}
                    options={meta.options.map((o) => ({
                      value: o.value as string,
                      label: o.label,
                    }))}
                    onChange={set(key)}
                  />
                </Field>
              )
            }
            const current = view[key]
            const placeholder =
              anthropic && key === 'LLM_MODEL'
                ? 'claude-opus-5-5'
                : anthropic && key === 'LLM_API_KEY'
                  ? 'sk-ant-…'
                  : meta.placeholder
            if (!meta.secret) {
              return (
                <Field key={key} label={meta.label}>
                  <Input
                    value={values[key]}
                    onChangeText={set(key)}
                    placeholder={placeholder}
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                </Field>
              )
            }
            const isRemoved = removed.has(key)
            const saved = current.source !== null && !isRemoved
            return (
              <Field
                key={key}
                label={meta.label}
                hint={isRemoved ? 'Removed when you save.' : undefined}
              >
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  <Input
                    style={{ flex: 1 }}
                    value={values[key]}
                    onChangeText={(text) => {
                      set(key)(text)
                      if (isRemoved) {
                        setRemoved((prev) => {
                          const next = new Set(prev)
                          next.delete(key)
                          return next
                        })
                      }
                    }}
                    placeholder={
                      saved ? `•••• ${current.hint ?? ''} (saved)` : placeholder
                    }
                    secureTextEntry
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                  {saved && (
                    <Button
                      variant="ghost"
                      size="icon"
                      icon="x"
                      accessibilityLabel={`Remove the saved ${meta.label}`}
                      onPress={() => {
                        set(key)('')
                        setRemoved((prev) => new Set(prev).add(key))
                      }}
                    />
                  )}
                </View>
              </Field>
            )
          })}
          {group.keys.includes('NTFY_TOPIC') && (
            <Button
              variant="outline"
              icon="bell"
              loading={testing}
              disabled={view.NTFY_TOPIC.source === null}
              onPress={test}
            >
              Send test reminder
            </Button>
          )}
        </View>
      ))}
      <Button onPress={save} loading={busy} style={{ marginTop: 8 }}>
        Save settings
      </Button>
    </>
  )
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 12, paddingBottom: 48 },
  dbRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
})
