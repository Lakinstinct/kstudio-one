import { clsx, type ClassValue } from 'clsx';

/** Class name helper used by every component. */
export const cn = (...inputs: ClassValue[]): string => clsx(inputs);
