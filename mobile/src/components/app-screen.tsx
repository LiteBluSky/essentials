import { useNavigation } from 'expo-router'
import { useEffect, useLayoutEffect, useRef } from 'react'
import { StyleSheet, TextInput, View } from 'react-native'
import type { ReactNode } from 'react'

import { AskBar } from '~/components/ask-bar'
import { NeedsDatabase } from '~/components/needs-database'
import { HeaderButtons } from '~/ui/header'
import { Button, Icon } from '~/ui/primitives'
import type { IconName } from '~/ui/primitives'
import { useTheme } from '~/ui/theme'

/** An app's tab: the page once a database is connected, and the Ask field
 * at the bottom (the web's floating field on phones). The header's search
 * and Settings buttons come from the tabs layout; an app adds its own with
 * `useHeaderActions`. */
export function AppScreen({
  children,
  ask = true,
}: {
  children: ReactNode
  ask?: boolean
}) {
  const { c } = useTheme()
  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <NeedsDatabase>
        <View style={{ flex: 1 }}>{children}</View>
        {ask && <AskBar />}
      </NeedsDatabase>
    </View>
  )
}

export type HeaderAction = {
  icon: IconName
  label: string
  onPress: () => void
}

/** The app's own header buttons (New folder, New item…), before search and
 * Settings. Handlers may change every render; the header is only rebuilt
 * when the buttons themselves change. */
export function useHeaderActions(actions: Array<HeaderAction>) {
  const navigation = useNavigation()
  const latest = useRef(actions)
  useEffect(() => {
    latest.current = actions
  })
  const key = actions.map((a) => `${a.icon}:${a.label}`).join('|')
  useLayoutEffect(() => {
    const buttons = key ? key.split('|') : []
    navigation.setOptions({
      headerRight: () => (
        <HeaderButtons>
          {buttons.map((button, i) => {
            const [icon, label] = button.split(':') as [IconName, string]
            return (
              <Button
                key={button}
                variant="ghost"
                size="icon"
                icon={icon}
                accessibilityLabel={label}
                onPress={() => latest.current[i]?.onPress()}
              />
            )
          })}
        </HeaderButtons>
      ),
    })
  }, [navigation, key])
}

/** The app's own search box (filters just its tree, like Ctrl+K). */
export function SearchBox({
  value,
  onChange,
  placeholder = 'Search',
}: {
  value: string
  onChange: (value: string) => void
  placeholder?: string
}) {
  const { c } = useTheme()
  return (
    <View style={[styles.search, { borderColor: c.input }]}>
      <Icon name="search" size={16} color={c.mutedForeground} />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={c.mutedForeground}
        style={{ flex: 1, color: c.foreground, paddingVertical: 8, fontSize: 15 }}
        returnKeyType="search"
        autoCorrect={false}
      />
      {value !== '' && (
        <Button
          variant="ghost"
          size="icon"
          icon="x"
          accessibilityLabel="Clear the search"
          onPress={() => onChange('')}
        />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 8,
    paddingLeft: 12,
    paddingRight: 2,
  },
})
