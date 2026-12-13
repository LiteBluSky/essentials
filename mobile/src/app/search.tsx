/**
 * The global search (the web's `z`): every app's folders and items,
 * grouped by app. A link opens in the browser; anything else opens (or a
 * folder is revealed) in its app.
 */
import { useQuery } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useEffect, useState } from 'react'
import { Pressable, SectionList, View } from 'react-native'

import type { SearchApp, SearchResult } from '@/lib/global-search'
import { globalSearch } from '@/server/search.functions'
import { SearchBox } from '~/components/app-screen'
import { NeedsDatabase } from '~/components/needs-database'
import { APPS } from '~/lib/apps'
import { openTarget, openUrl } from '~/lib/open'
import { Empty, Icon, Spinner, Text } from '~/ui/primitives'
import { useTheme } from '~/ui/theme'

const ORDER: Array<SearchApp> = ['bookmarks', 'notes', 'tasks', 'contacts']

export default function SearchScreen() {
  return (
    <NeedsDatabase>
      <Search />
    </NeedsDatabase>
  )
}

function Search() {
  const { c } = useTheme()
  const [text, setText] = useState('')
  const [query, setQuery] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => setQuery(text.trim()), 200)
    return () => clearTimeout(timer)
  }, [text])
  const results = useQuery({
    queryKey: ['search', query],
    queryFn: () => globalSearch({ data: { query } }),
    placeholderData: (previous) => previous,
  })

  const sections = ORDER.map((app) => ({
    app,
    title: APPS.find((a) => a.route === app)?.name ?? app,
    data: results.data?.[app] ?? [],
  })).filter((s) => s.data.length > 0)

  function pick(app: SearchApp, result: SearchResult) {
    if (result.url) {
      void openUrl(result.url)
      return
    }
    router.back()
    openTarget({ app, kind: result.kind, id: result.id })
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <View style={{ padding: 12 }}>
        <SearchBox value={text} onChange={setText} placeholder="Search everything" />
      </View>
      {results.isLoading ? (
        <Spinner />
      ) : (
        <SectionList
          sections={sections}
          keyboardShouldPersistTaps="handled"
          keyExtractor={(item) => `${item.kind}-${item.id}`}
          ListEmptyComponent={<Empty icon="search" title="Nothing found" />}
          renderSectionHeader={({ section }) => (
            <Text
              variant="small"
              style={{ paddingHorizontal: 16, paddingVertical: 6, backgroundColor: c.muted }}
            >
              {section.title}
            </Text>
          )}
          renderItem={({ item, section }) => (
            <Pressable
              onPress={() => pick(section.app, item)}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                paddingHorizontal: 16,
                paddingVertical: 10,
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <Icon
                name={item.kind === 'folder' ? 'folder' : item.url ? 'link' : item.done ? 'check-circle' : 'file'}
                size={16}
                color={c.mutedForeground}
              />
              <View style={{ flex: 1 }}>
                <Text
                  numberOfLines={1}
                  style={item.done ? { textDecorationLine: 'line-through' } : undefined}
                >
                  {item.label}
                </Text>
                {item.path !== '' && (
                  <Text variant="small" numberOfLines={1}>
                    {item.path}
                  </Text>
                )}
              </View>
            </Pressable>
          )}
        />
      )}
    </View>
  )
}
