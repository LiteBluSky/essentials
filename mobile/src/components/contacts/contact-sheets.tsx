import * as Clipboard from 'expo-clipboard'
import { useState } from 'react'
import type { ComponentProps } from 'react'
import { Linking, Pressable, View } from 'react-native'

import type { Contact } from '@/db/schema'
import {
  MONTHS,
  ageOn,
  birthdayLabel,
  formatBirthdayValue,
  isBirthdayOn,
  parseBirthday,
} from '@/lib/contacts/birthday'
import { contactInput } from '@/lib/contacts/schemas'
import type { ContactInput } from '@/lib/contacts/schemas'
import { mapsHref, telHref } from '@/lib/contacts/tree'
import { ReferenceText } from '~/components/reference'
import { folderOptions } from '~/components/tree'
import type { FolderOption } from '~/components/tree'
import { openUrl } from '~/lib/open'
import { Select, Sheet, useToast } from '~/ui/overlays'
import { Button, Field, Icon, Input, Text } from '~/ui/primitives'
import type { IconName } from '~/ui/primitives'
import { useTheme } from '~/ui/theme'

/** "14 March 1990 · 36", "· today!" on the day. */
export function birthdayText(value: string, now = new Date()) {
  const birthday = parseBirthday(value)
  if (!birthday) return null
  const age = ageOn(birthday, now)
  const today = isBirthdayOn(birthday, now)
  return [birthdayLabel(birthday), age !== null ? String(age) : null, today ? 'today!' : null]
    .filter(Boolean)
    .join(' · ')
}

function ActionRow({
  icon,
  value,
  onPress,
}: {
  icon: IconName
  value: string
  onPress: () => void
}) {
  const { c } = useTheme()
  const toast = useToast()
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <Pressable
        onPress={onPress}
        style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 }}
      >
        <Icon name={icon} size={18} color={c.mutedForeground} />
        <Text style={{ flex: 1 }}>{value}</Text>
      </Pressable>
      <Button
        variant="ghost"
        size="icon"
        icon="copy"
        accessibilityLabel="Copy"
        onPress={() => {
          void Clipboard.setStringAsync(value)
          toast({ title: 'Copied', type: 'success' })
        }}
      />
    </View>
  )
}

/** A contact's details (the web's `ContactView`). */
export function ContactView({
  contact,
  path,
  onClose,
  onEdit,
  onDelete,
}: {
  contact: Contact | null
  path: Array<string>
  onClose: () => void
  onEdit: (contact: Contact) => void
  onDelete: (contact: Contact) => void
}) {
  if (!contact) return <Sheet open={false} onClose={onClose}>{null}</Sheet>
  const birthday = birthdayText(contact.birthday)
  return (
    <Sheet
      open
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" icon="trash-2" onPress={() => onDelete(contact)} />
          <Button icon="edit-2" onPress={() => onEdit(contact)}>
            Edit
          </Button>
        </>
      }
    >
      {path.length > 0 && <Text variant="small">{path.join(' / ')}</Text>}
      <Text variant="title" style={{ fontSize: 22 }} selectable>
        {contact.name}
      </Text>
      {contact.knownFrom !== '' && <Text variant="muted">Known from {contact.knownFrom}</Text>}
      <View>
        {contact.phone !== '' && (
          <ActionRow
            icon="phone"
            value={contact.phone}
            onPress={() => void Linking.openURL(telHref(contact.phone))}
          />
        )}
        {contact.email !== '' && (
          <ActionRow
            icon="mail"
            value={contact.email}
            onPress={() => void Linking.openURL(`mailto:${contact.email}`)}
          />
        )}
        {contact.address !== '' && (
          <ActionRow
            icon="map-pin"
            value={contact.address}
            onPress={() => void openUrl(mapsHref(contact.address))}
          />
        )}
        {birthday && (
          <View style={{ flexDirection: 'row', gap: 10, paddingVertical: 8 }}>
            <Icon name="gift" size={18} />
            <Text>{birthday}</Text>
          </View>
        )}
      </View>
      {contact.description !== '' && <ReferenceText text={contact.description} />}
    </Sheet>
  )
}

export type ContactDraft = { contact?: Contact; folderId: number | null }

const DAYS = Array.from({ length: 31 }, (_, i) => ({ value: i + 1, label: String(i + 1) }))
const MONTH_OPTIONS = MONTHS.map((name, i) => ({ value: i + 1, label: name }))

/** New / edit contact (the web's contact form). */
export function ContactForm(props: ComponentProps<typeof ContactFormSheet>) {
  return props.draft ? <ContactFormSheet {...props} /> : null
}

function ContactFormSheet({
  draft,
  folders,
  onClose,
  onSave,
}: {
  draft: ContactDraft | null
  folders: Array<FolderOption>
  onClose: () => void
  onSave: (input: ContactInput, contact?: Contact) => Promise<boolean>
}) {
  const contact = draft?.contact
  const birthday = contact ? parseBirthday(contact.birthday) : null
  const [values, setValues] = useState({
    name: contact?.name ?? '',
    phone: contact?.phone ?? '',
    email: contact?.email ?? '',
    address: contact?.address ?? '',
    knownFrom: contact?.knownFrom ?? '',
    description: contact?.description ?? '',
  })
  const [day, setDay] = useState<number | null>(birthday?.day ?? null)
  const [month, setMonth] = useState<number | null>(birthday?.month ?? null)
  const [year, setYear] = useState(birthday?.year ? String(birthday.year) : '')
  const [folderId, setFolderId] = useState<number | null>(
    contact ? contact.folderId : (draft?.folderId ?? null),
  )
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const { c: colors } = useTheme()

  const set = (key: keyof typeof values) => (text: string) =>
    setValues((v) => ({ ...v, [key]: text }))

  async function save() {
    let birthday = ''
    if (day !== null || month !== null || year.trim()) {
      if (day === null || month === null) {
        setError('Pick a day and a month for the birthday (the year is optional)')
        return
      }
      birthday = formatBirthdayValue({ day, month, year: year.trim() ? Number(year) : null })
    }
    const parsed = contactInput.safeParse({ ...values, birthday, folderId })
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check the contact')
      return
    }
    setBusy(true)
    const ok = await onSave(parsed.data, draft?.contact)
    setBusy(false)
    if (ok) onClose()
  }

  return (
    <Sheet
      open={draft !== null}
      onClose={onClose}
      title={draft?.contact ? 'Edit contact' : 'New contact'}
      footer={
        <>
          <Button variant="outline" onPress={onClose}>
            Cancel
          </Button>
          <Button onPress={save} loading={busy}>
            Save
          </Button>
        </>
      }
    >
      {error && <Text style={{ color: colors.destructive }}>{error}</Text>}
      <Field label="Name">
        <Input value={values.name} onChangeText={set('name')} autoFocus={!draft?.contact} />
      </Field>
      <Field label="Phone">
        <Input value={values.phone} onChangeText={set('phone')} keyboardType="phone-pad" />
      </Field>
      <Field label="Email">
        <Input
          value={values.email}
          onChangeText={set('email')}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
        />
      </Field>
      <Field label="Known from">
        <Input value={values.knownFrom} onChangeText={set('knownFrom')} placeholder="Work, school…" />
      </Field>
      <Field label="Birthday">
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Select
              title="Day"
              value={day}
              placeholder="Day"
              options={[{ value: null, label: 'None' }, ...DAYS]}
              onChange={setDay}
            />
          </View>
          <View style={{ flex: 2 }}>
            <Select
              title="Month"
              value={month}
              placeholder="Month"
              options={[{ value: null, label: 'None' }, ...MONTH_OPTIONS]}
              onChange={setMonth}
            />
          </View>
          <Input
            style={{ flex: 1 }}
            value={year}
            onChangeText={(t) => setYear(t.replace(/\D/g, '').slice(0, 4))}
            placeholder="Year"
            keyboardType="number-pad"
          />
        </View>
      </Field>
      <Field label="Folder">
        <Select title="Folder" value={folderId} options={folderOptions(folders)} onChange={setFolderId} />
      </Field>
      <Field label="Address">
        <Input value={values.address} onChangeText={set('address')} multiline />
      </Field>
      <Field label="Context">
        <Input
          value={values.description}
          onChangeText={set('description')}
          multiline
          placeholder="Anything worth remembering"
        />
      </Field>
    </Sheet>
  )
}
