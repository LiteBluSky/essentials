import Feather from '@expo/vector-icons/Feather'
import {
  ActivityIndicator,
  Pressable,
  Text as RNText,
  TextInput,
  View,
  StyleSheet,
} from 'react-native'
import type { ComponentProps, ReactNode } from 'react'
import type {
  PressableProps,
  StyleProp,
  TextProps,
  TextStyle,
  ViewStyle,
} from 'react-native'

import { useTheme } from '~/ui/theme'

/** Feather is the set lucide (the web app's icons) grew out of. */
export type IconName = ComponentProps<typeof Feather>['name']

export function Icon({
  name,
  size = 18,
  color,
}: {
  name: IconName
  size?: number
  color?: string
}) {
  const { c } = useTheme()
  return <Feather name={name} size={size} color={color ?? c.foreground} />
}

type TextVariant = 'body' | 'muted' | 'small' | 'title' | 'heading' | 'mono'

export function Text({
  variant = 'body',
  style,
  ...props
}: TextProps & { variant?: TextVariant }) {
  const { c } = useTheme()
  const base: TextStyle =
    variant === 'muted'
      ? { color: c.mutedForeground, fontSize: 14 }
      : variant === 'small'
        ? { color: c.mutedForeground, fontSize: 12 }
        : variant === 'title'
          ? { color: c.foreground, fontSize: 22, fontWeight: '600' }
          : variant === 'heading'
            ? { color: c.foreground, fontSize: 16, fontWeight: '600' }
            : variant === 'mono'
              ? { color: c.foreground, fontSize: 14, fontFamily: 'monospace' }
              : { color: c.foreground, fontSize: 15 }
  return <RNText {...props} style={[base, style]} />
}

type ButtonVariant =
  | 'default'
  | 'secondary'
  | 'outline'
  | 'ghost'
  | 'destructive'

export function Button({
  children,
  icon,
  variant = 'default',
  size = 'default',
  loading,
  disabled,
  style,
  ...props
}: Omit<PressableProps, 'children' | 'style'> & {
  children?: ReactNode
  icon?: IconName
  variant?: ButtonVariant
  size?: 'default' | 'sm' | 'icon'
  loading?: boolean
  style?: StyleProp<ViewStyle>
}) {
  const { c } = useTheme()
  const bg =
    variant === 'default'
      ? c.primary
      : variant === 'secondary'
        ? c.secondary
        : variant === 'destructive'
          ? c.destructive
          : 'transparent'
  const fg =
    variant === 'default'
      ? c.primaryForeground
      : variant === 'destructive'
        ? '#ffffff'
        : c.foreground
  const off = disabled || loading
  return (
    <Pressable
      {...props}
      disabled={off}
      hitSlop={size === 'icon' ? 6 : undefined}
      style={({ pressed }) => [
        styles.button,
        size === 'sm' && styles.buttonSm,
        size === 'icon' && styles.buttonIcon,
        {
          backgroundColor: bg,
          borderColor: variant === 'outline' ? c.border : 'transparent',
          opacity: off ? 0.5 : pressed ? 0.7 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={fg} />
      ) : icon ? (
        <Icon name={icon} size={size === 'sm' ? 15 : 18} color={fg} />
      ) : null}
      {children !== undefined &&
        (typeof children === 'string' ? (
          <RNText
            style={{
              color: fg,
              fontSize: size === 'sm' ? 13 : 15,
              fontWeight: '500',
            }}
          >
            {children}
          </RNText>
        ) : (
          children
        ))}
    </Pressable>
  )
}

export function Input({
  style,
  invalid,
  multiline,
  ...props
}: ComponentProps<typeof TextInput> & { invalid?: boolean }) {
    const { c } = useTheme()
    return (
      <TextInput
        placeholderTextColor={c.mutedForeground}
        multiline={multiline}
        {...props}
        style={[
          styles.input,
          multiline && styles.textarea,
          {
            color: c.foreground,
            borderColor: invalid ? c.destructive : c.input,
            backgroundColor: c.background,
          },
          style,
        ]}
      />
    )
}

export function Field({
  label,
  error,
  hint,
  children,
}: {
  label?: string
  error?: string | null
  hint?: string
  children: ReactNode
}) {
  const { c } = useTheme()
  return (
    <View style={styles.field}>
      {label && <Text style={styles.label}>{label}</Text>}
      {children}
      {error ? (
        <Text style={{ color: c.destructive, fontSize: 13 }}>{error}</Text>
      ) : hint ? (
        <Text variant="small">{hint}</Text>
      ) : null}
    </View>
  )
}

export function Card({
  children,
  style,
}: {
  children: ReactNode
  style?: StyleProp<ViewStyle>
}) {
  const { c } = useTheme()
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: c.card, borderColor: c.border },
        style,
      ]}
    >
      {children}
    </View>
  )
}

export function Separator() {
  const { c } = useTheme()
  return (
    <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.border }} />
  )
}

export function Badge({
  children,
  color,
}: {
  children: ReactNode
  color?: string
}) {
  const { c } = useTheme()
  return (
    <View
      style={[
        styles.badge,
        { borderColor: color ?? c.border, backgroundColor: c.muted },
      ]}
    >
      <RNText style={{ color: color ?? c.foreground, fontSize: 12 }}>
        {children}
      </RNText>
    </View>
  )
}

/** A round check (tasks) or square box (note checklists). */
export function Check({
  checked,
  color,
  square,
  onPress,
  size = 22,
}: {
  checked: boolean
  color?: string
  square?: boolean
  onPress?: () => void
  size?: number
}) {
  const { c } = useTheme()
  const tint = color ?? c.foreground
  return (
    <Pressable
      onPress={onPress}
      hitSlop={10}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      style={{
        width: size,
        height: size,
        borderRadius: square ? 5 : size / 2,
        borderWidth: 2,
        borderColor: tint,
        backgroundColor: checked ? tint : 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {checked && (
        <Feather name="check" size={size - 8} color={c.background} />
      )}
    </Pressable>
  )
}

/** A row of options, one picked (the web's toggle button groups). */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T
  options: Array<{ value: T; label: string; icon?: IconName }>
  onChange: (value: T) => void
}) {
  const { c } = useTheme()
  return (
    <View style={[styles.segmented, { backgroundColor: c.muted }]}>
      {options.map((option) => {
        const on = option.value === value
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            style={[
              styles.segment,
              on && { backgroundColor: c.background, borderColor: c.border },
            ]}
          >
            {option.icon && (
              <Icon
                name={option.icon}
                size={14}
                color={on ? c.foreground : c.mutedForeground}
              />
            )}
            <RNText
              style={{
                color: on ? c.foreground : c.mutedForeground,
                fontSize: 13,
                fontWeight: on ? '600' : '400',
              }}
            >
              {option.label}
            </RNText>
          </Pressable>
        )
      })}
    </View>
  )
}

export function Empty({
  icon,
  title,
  description,
  children,
}: {
  icon?: IconName
  title: string
  description?: string
  children?: ReactNode
}) {
  const { c } = useTheme()
  return (
    <View style={styles.empty}>
      {icon && <Icon name={icon} size={28} color={c.mutedForeground} />}
      <Text variant="heading">{title}</Text>
      {description && (
        <Text variant="muted" style={{ textAlign: 'center' }}>
          {description}
        </Text>
      )}
      {children}
    </View>
  )
}

export function Spinner() {
  const { c } = useTheme()
  return <ActivityIndicator color={c.mutedForeground} />
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <Text variant="small" style={styles.sectionTitle}>
      {children}
    </Text>
  )
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 8,
    borderWidth: 1,
  },
  buttonSm: { minHeight: 32, paddingHorizontal: 10, gap: 6 },
  buttonIcon: { minHeight: 36, width: 36, paddingHorizontal: 0 },
  input: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 15,
  },
  textarea: { minHeight: 96, textAlignVertical: 'top' },
  field: { gap: 6 },
  label: { fontSize: 14, fontWeight: '500' },
  card: { borderWidth: 1, borderRadius: 12, padding: 14, gap: 8 },
  badge: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    alignSelf: 'flex-start',
  },
  segmented: { flexDirection: 'row', borderRadius: 8, padding: 3, gap: 3 },
  segment: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  empty: { alignItems: 'center', gap: 8, paddingVertical: 40, paddingHorizontal: 24 },
  sectionTitle: {
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    fontWeight: '600',
    marginTop: 12,
    marginBottom: 4,
  },
})
