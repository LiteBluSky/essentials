import { createContext, use, useCallback, useRef, useState } from 'react'
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { ReactNode } from 'react'

import { Button, Icon, Separator, Text } from '~/ui/primitives'
import type { IconName } from '~/ui/primitives'
import { useTheme } from '~/ui/theme'

/** A bottom sheet over the page (the web app's dialogs). Back / a tap on
 * the dimmed page closes it. */
export function Sheet({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  scroll = true,
}: {
  open: boolean
  onClose: () => void
  title?: string
  description?: string
  children: ReactNode
  footer?: ReactNode
  scroll?: boolean
}) {
  const { c } = useTheme()
  const insets = useSafeAreaInsets()
  return (
    <Modal
      visible={open}
      transparent
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.sheetRoot}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <Pressable
          style={[StyleSheet.absoluteFill, { backgroundColor: c.overlay }]}
          onPress={onClose}
          accessibilityLabel="Close"
        />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: c.background,
              borderColor: c.border,
              paddingBottom: Math.max(insets.bottom, 12),
            },
          ]}
        >
          <View style={[styles.grabber, { backgroundColor: c.border }]} />
          {(title || description) && (
            <View style={styles.sheetHeader}>
              {title && <Text variant="heading">{title}</Text>}
              {description && <Text variant="muted">{description}</Text>}
            </View>
          )}
          {scroll ? (
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.sheetBody}
            >
              {children}
            </ScrollView>
          ) : (
            <View style={[styles.sheetBody, { flexShrink: 1 }]}>{children}</View>
          )}
          {footer && <View style={styles.sheetFooter}>{footer}</View>}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}

export type MenuItem = {
  label: string
  icon?: IconName
  destructive?: boolean
  disabled?: boolean
  onPress: () => void
}

type MenuState = { title?: string; items: Array<MenuItem> } | null

const MenuContext = createContext<((menu: NonNullable<MenuState>) => void) | null>(
  null,
)

/** The row menus (the web's ⋮ and right-click menus): `useMenu()(…)` opens
 * one, e.g. on a long press. */
export function MenuProvider({ children }: { children: ReactNode }) {
  const [menu, setMenu] = useState<MenuState>(null)
  const { c } = useTheme()
  return (
    <MenuContext value={setMenu}>
      {children}
      <Sheet open={menu !== null} onClose={() => setMenu(null)} title={menu?.title}>
        <View>
          {menu?.items.map((item, i) => (
            <View key={`${item.label}-${i}`}>
              {i > 0 && <Separator />}
              <Pressable
                disabled={item.disabled}
                onPress={() => {
                  setMenu(null)
                  // After the sheet starts closing, so a follow-up sheet or
                  // alert isn't swallowed.
                  setTimeout(item.onPress, 250)
                }}
                style={({ pressed }) => [
                  styles.menuItem,
                  { opacity: item.disabled ? 0.4 : pressed ? 0.6 : 1 },
                ]}
              >
                {item.icon && (
                  <Icon
                    name={item.icon}
                    color={item.destructive ? c.destructive : c.foreground}
                  />
                )}
                <Text
                  style={item.destructive ? { color: c.destructive } : undefined}
                >
                  {item.label}
                </Text>
              </Pressable>
            </View>
          ))}
        </View>
      </Sheet>
    </MenuContext>
  )
}

export function useMenu() {
  const open = use(MenuContext)
  if (!open) throw new Error('useMenu outside MenuProvider')
  return open
}

type Toast = {
  id: number
  title: string
  description?: string
  type?: 'success' | 'error' | 'info'
  action?: { label: string; onPress: () => void }
}

const ToastContext = createContext<((toast: Omit<Toast, 'id'>) => void) | null>(
  null,
)

/** Short messages at the bottom (the web app's toasts), with an optional
 * button (Open, Undo). */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Array<Toast>>([])
  const next = useRef(1)
  const insets = useSafeAreaInsets()
  const { c } = useTheme()

  const dismiss = useCallback(
    (id: number) => setToasts((all) => all.filter((t) => t.id !== id)),
    [],
  )
  const add = useCallback(
    (toast: Omit<Toast, 'id'>) => {
      const id = next.current++
      setToasts((all) => [...all.slice(-2), { ...toast, id }])
      setTimeout(() => dismiss(id), toast.action ? 7000 : 4000)
    },
    [dismiss],
  )

  return (
    <ToastContext value={add}>
      {children}
      <View
        pointerEvents="box-none"
        style={[styles.toasts, { bottom: insets.bottom + 72 }]}
      >
        {toasts.map((toast) => (
          <Pressable
            key={toast.id}
            onPress={() => dismiss(toast.id)}
            style={[
              styles.toast,
              {
                backgroundColor: c.card,
                borderColor:
                  toast.type === 'error'
                    ? c.destructive
                    : toast.type === 'success'
                      ? c.success
                      : c.border,
              },
            ]}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ fontWeight: '600' }}>{toast.title}</Text>
              {toast.description && (
                <Text variant="muted" numberOfLines={4}>
                  {toast.description}
                </Text>
              )}
            </View>
            {toast.action && (
              <Button
                size="sm"
                variant="outline"
                onPress={() => {
                  dismiss(toast.id)
                  toast.action?.onPress()
                }}
              >
                {toast.action.label}
              </Button>
            )}
          </Pressable>
        ))}
      </View>
    </ToastContext>
  )
}

export function useToast() {
  const add = use(ToastContext)
  if (!add) throw new Error('useToast outside ToastProvider')
  return add
}

/** A select (the web's `Select`): the value in a field; a tap lists the
 * options in a sheet. */
export function Select<T extends string | number | null>({
  value,
  options,
  onChange,
  title,
  placeholder = 'Pick one',
}: {
  value: T
  options: Array<{ value: T; label: string; depth?: number }>
  onChange: (value: T) => void
  title?: string
  placeholder?: string
}) {
  const [open, setOpen] = useState(false)
  const { c } = useTheme()
  const current = options.find((o) => o.value === value)
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        style={[styles.select, { borderColor: c.input }]}
        accessibilityRole="button"
      >
        <Text style={{ flex: 1 }} numberOfLines={1}>
          {current?.label ?? placeholder}
        </Text>
        <Icon name="chevron-down" color={c.mutedForeground} />
      </Pressable>
      <Sheet open={open} onClose={() => setOpen(false)} title={title}>
        <View>
          {options.map((option, i) => {
            const on = option.value === value
            return (
              <View key={`${String(option.value)}-${i}`}>
                {i > 0 && <Separator />}
                <Pressable
                  onPress={() => {
                    onChange(option.value)
                    setOpen(false)
                  }}
                  style={({ pressed }) => [
                    styles.menuItem,
                    {
                      paddingLeft: 4 + (option.depth ?? 0) * 18,
                      opacity: pressed ? 0.6 : 1,
                    },
                  ]}
                >
                  <Text style={{ flex: 1, fontWeight: on ? '600' : '400' }}>
                    {option.label}
                  </Text>
                  {on && <Icon name="check" />}
                </Pressable>
              </View>
            )
          })}
        </View>
      </Sheet>
    </>
  )
}

const styles = StyleSheet.create({
  sheetRoot: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '92%',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
  },
  grabber: {
    width: 40,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginTop: 8,
    marginBottom: 4,
  },
  sheetHeader: { paddingHorizontal: 20, paddingTop: 8, gap: 4 },
  sheetBody: { padding: 20, gap: 14 },
  sheetFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    paddingHorizontal: 20,
    paddingTop: 4,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 4,
  },
  toasts: { position: 'absolute', left: 12, right: 12, gap: 8 },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },
  select: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
})
