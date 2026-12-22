import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from 'react'

type ButtonVariant = 'primary' | 'secondary' | 'ghost'
type ButtonSize = 'sm' | 'md' | 'lg'

interface BaseProps {
  variant?: ButtonVariant
  size?: ButtonSize
  className?: string
  children: ReactNode
}

type ButtonAsButton = BaseProps &
  ButtonHTMLAttributes<HTMLButtonElement> & {
    href?: undefined
  }

type ButtonAsLink = BaseProps &
  AnchorHTMLAttributes<HTMLAnchorElement> & {
    href: string
  }

export type ButtonProps = ButtonAsButton | ButtonAsLink

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-gold text-midnight border border-gold hover:bg-[#e1c690] active:scale-[0.985]',
  secondary:
    'bg-transparent text-soft border border-soft/35 hover:border-gold hover:text-gold active:scale-[0.985]',
  ghost:
    'bg-transparent text-soft/85 border border-transparent hover:text-gold active:scale-[0.985]',
}

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'px-4 py-2 text-[11px] tracking-[0.2em]',
  md: 'px-6 py-3 text-xs tracking-[0.2em]',
  lg: 'px-7 py-3.5 text-xs tracking-[0.22em]',
}

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  ...props
}: ButtonProps) {
  const classes = [
    'group inline-flex items-center justify-center gap-2.5 rounded-[2px] font-mono uppercase whitespace-nowrap cursor-pointer',
    'transition-[transform,opacity,background-color,border-color,color] duration-300 ease-[var(--ease-out-expo)]',
    'disabled:opacity-50 disabled:cursor-not-allowed',
    VARIANT_CLASSES[variant],
    SIZE_CLASSES[size],
    className,
  ]
    .filter(Boolean)
    .join(' ')

  if ('href' in props && props.href !== undefined) {
    return (
      <a className={classes} {...props}>
        {children}
      </a>
    )
  }

  const buttonProps = props as ButtonHTMLAttributes<HTMLButtonElement>
  return (
    <button type={buttonProps.type ?? 'button'} className={classes} {...buttonProps}>
      {children}
    </button>
  )
}
