/**
 * Contacts (the web app's /contacts): the search and the folder tree; a tap
 * shows the details (call, email, maps), the form edits.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import * as Clipboard from 'expo-clipboard'
import { useMemo, useState } from 'react'
import { View } from 'react-native'

import type { Contact } from '@/db/schema'
import type { ContactInput } from '@/lib/contacts/schemas'
import {
  buildTree,
  childIds,
  filterTree,
  flattenFolders,
  folderPath,
} from '@/lib/contacts/tree'
import type { FolderNode } from '@/lib/contacts/tree'
import {
  contactsTreeQueryOptions,
  createContact,
  createFolder,
  deleteContact,
  deleteFolder,
  moveContact,
  updateContact,
  updateFolder,
} from '@/server/contacts.functions'
import { AppScreen, SearchBox, useHeaderActions } from '~/components/app-screen'
import { ContactForm, ContactView, birthdayText } from '~/components/contacts/contact-sheets'
import type { ContactDraft } from '~/components/contacts/contact-sheets'
import { ancestry, useFolderApp } from '~/components/folder-app'
import { useConnected } from '~/components/needs-database'
import { FolderTree, ItemRow, confirmDelete, useExpanded } from '~/components/tree'
import { useOpenTarget } from '~/lib/open'
import { useAction } from '~/lib/use-action'
import { useMenu, useToast } from '~/ui/overlays'
import type { MenuItem } from '~/ui/overlays'
import { Empty, Icon, Spinner } from '~/ui/primitives'
import { useTheme } from '~/ui/theme'

const KEY = ['contacts', 'tree']

export default function ContactsScreen() {
  return (
    <AppScreen>
      <Contacts />
    </AppScreen>
  )
}

function Contacts() {
  const { c } = useTheme()
  const connected = useConnected()
  const openMenu = useMenu()
  const toast = useToast()
  const queryClient = useQueryClient()
  const query = useQuery({ ...contactsTreeQueryOptions, enabled: connected })
  const { expanded, toggle, open: openFolders } = useExpanded('contacts')
  const [search, setSearch] = useState('')
  const [viewing, setViewing] = useState<number | null>(null)
  const [draft, setDraft] = useState<ContactDraft | null>(null)

  const tree = useMemo(
    () => (query.data ? buildTree(query.data.folders, query.data.contacts) : null),
    [query.data],
  )
  const shown = useMemo(() => (tree ? filterTree(tree, search) : null), [tree, search])
  const viewed = query.data?.contacts.find((x) => x.id === viewing) ?? null

  const folders = useFolderApp<FolderNode, 'contact'>({
    treeKey: KEY,
    noun: 'contact',
    countOf: (node) => node.contactCount,
    siblingIds: (kind, parentId) => (tree ? childIds(tree, kind, parentId) : []),
    flatten: (exclude) => (tree ? flattenFolders(tree, exclude) : []),
    createFolder,
    updateFolder,
    deleteFolder,
    move: moveContact,
    onNewItem: (folderId) => setDraft({ folderId }),
    onFolderCreated: (parentId) => parentId !== null && openFolders([parentId]),
  })

  const save = useAction(
    async (input: ContactInput, contact?: Contact) => {
      if (contact) {
        await updateContact({ data: { ...input, id: contact.id } })
        setViewing(contact.id)
      } else {
        await createContact({ data: input })
        if (input.folderId !== null) openFolders([input.folderId])
      }
      return true
    },
    { invalidate: [KEY], failure: "Couldn't save the contact" },
  )

  useHeaderActions([
    { icon: 'folder-plus', label: 'New folder', onPress: () => folders.newFolder() },
    { icon: 'user-plus', label: 'New contact', onPress: () => setDraft({ folderId: null }) },
  ])

  useOpenTarget(
    'contacts',
    (target) => {
      if (target.kind === 'item') setViewing(target.id)
      else if (query.data) {
        setSearch('')
        openFolders(ancestry(query.data.folders, target.id))
      }
    },
    !!query.data,
  )

  function askDelete(contact: Contact) {
    confirmDelete(`Delete "${contact.name}"?`, 'This can’t be undone.', async () => {
      try {
        await deleteContact({ data: { id: contact.id } })
        setViewing(null)
      } catch (e) {
        toast({ title: "Couldn't delete it", description: String(e), type: 'error' })
      }
      await queryClient.invalidateQueries({ queryKey: KEY })
    })
  }

  function copy(value: string) {
    void Clipboard.setStringAsync(value)
    toast({ title: 'Copied', type: 'success' })
  }

  function contactMenu(contact: Contact) {
    const items: Array<MenuItem> = [
      { label: 'Open', icon: 'eye', onPress: () => setViewing(contact.id) },
      {
        label: 'Edit / move',
        icon: 'edit-2',
        onPress: () => setDraft({ contact, folderId: contact.folderId }),
      },
    ]
    if (contact.phone) items.push({ label: 'Copy phone', icon: 'phone', onPress: () => copy(contact.phone) })
    if (contact.email) items.push({ label: 'Copy email', icon: 'mail', onPress: () => copy(contact.email) })
    if (!search) items.push(...folders.moveItems('contact', contact.id, contact.folderId))
    items.push({ label: 'Delete', icon: 'trash-2', destructive: true, onPress: () => askDelete(contact) })
    openMenu({ title: contact.name, items })
  }

  const renderContact = (contact: Contact, depth: number) => {
    const birthday = birthdayText(contact.birthday)
    return (
      <ItemRow
        depth={depth}
        left={
          <Icon
            name={birthday?.endsWith('today!') ? 'gift' : 'user'}
            size={17}
            color={c.mutedForeground}
          />
        }
        title={contact.name}
        subtitle={contact.knownFrom || contact.phone || contact.email}
        onPress={() => setViewing(contact.id)}
        onMenu={() => contactMenu(contact)}
      />
    )
  }

  if (!shown || !tree) {
    return query.error ? (
      <Empty icon="alert-circle" title="Couldn't load" description={query.error.message} />
    ) : (
      <View style={{ paddingTop: 40 }}>
        <Spinner />
      </View>
    )
  }

  return (
    <>
      <FolderTree
        folders={shown.folders}
        items={shown.contacts}
        itemsOf={(node) => node.contacts}
        countOf={(node) => node.contactCount}
        expanded={expanded}
        forceOpen={search !== ''}
        onToggle={toggle}
        onFolderMenu={folders.folderMenu}
        renderItem={renderContact}
        header={
          <View style={{ padding: 12 }}>
            <SearchBox value={search} onChange={setSearch} placeholder="Search contacts" />
          </View>
        }
        empty={
          shown.folders.length === 0 && shown.contacts.length === 0 ? (
            <Empty
              icon="users"
              title={search ? 'Nothing matches' : 'No contacts yet'}
              description={search ? undefined : 'Tap + to add someone.'}
            />
          ) : undefined
        }
      />
      {folders.folderSheet}
      <ContactView
        contact={viewed}
        path={viewed ? folderPath(tree, viewed.folderId) : []}
        onClose={() => setViewing(null)}
        onEdit={(contact) => {
          setViewing(null)
          setDraft({ contact, folderId: contact.folderId })
        }}
        onDelete={askDelete}
      />
      <ContactForm
        draft={draft}
        folders={flattenFolders(tree)}
        onClose={() => setDraft(null)}
        onSave={async (input, contact) => (await save.run(input, contact)) === true}
      />
    </>
  )
}
