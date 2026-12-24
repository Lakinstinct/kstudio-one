import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { cn } from '../lib';

export type ButtonVariant = 'primary' | 'secondary' | 'accent' | 'danger';

const VARIANT: Record<ButtonVariant, string> = {
  primary: 'bg-blue text-white hover:brightness-110',
  secondary: 'bg-fill text-blue-text hover:bg-fill-press',
  accent: 'bg-orange text-[#1C1200] hover:brightness-105',
  danger: 'bg-red/15 text-red hover:bg-red/25',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', className, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(
        'inline-flex min-h-tap items-center justify-center gap-2 rounded-btn px-[18px] py-2.5 text-[15px] font-semibold leading-5',
        'transition-[transform,background-color,opacity,filter] duration-300 ease-spring active:scale-[.96] active:duration-80',
        'disabled:pointer-events-none disabled:opacity-40',
        VARIANT[variant],
        className,
      )}
      {...rest}
    />
  );
});

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Required: icon-only buttons need an accessible name. */
  label: string;
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, className, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        'grid h-9 min-w-9 place-items-center rounded-input text-label-2 transition-[transform,background-color] duration-300 ease-spring',
        'hover:bg-fill active:scale-90 active:duration-80',
        className,
      )}
      {...rest}
    />
  );
});
