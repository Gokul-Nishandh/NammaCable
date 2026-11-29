import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

// Local shadcn-style primitives. Variants inherit the app's semantic tokens.
export function Button({ className = '', type = 'button', ...props }: ComponentProps<'button'>) {
  return <button type={type} className={cn('button', className)} {...props} />
}

export function Input({ className = '', ...props }: ComponentProps<'input'>) {
  return <input className={cn('input', className)} {...props} />
}
