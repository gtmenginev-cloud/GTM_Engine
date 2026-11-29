import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Link } from 'react-router-dom';

export type ButtonVariant = 'primary' | 'secondary' | 'soft' | 'danger-outline';
type Size = 'sm' | 'md' | 'lg';

function cls(variant: ButtonVariant, size: Size, extra?: string) {
  return ['btn', `btn--${variant}`, size !== 'md' && `btn--${size}`, extra].filter(Boolean).join(' ');
}

export function Button({
  variant = 'secondary',
  size = 'md',
  className,
  type = 'button',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: Size }) {
  return <button type={type} className={cls(variant, size, className)} {...rest} />;
}

export function ButtonLink({
  to,
  variant = 'secondary',
  size = 'md',
  children,
}: {
  to: string;
  variant?: ButtonVariant;
  size?: Size;
  children: ReactNode;
}) {
  return (
    <Link to={to} className={cls(variant, size)}>
      {children}
    </Link>
  );
}
