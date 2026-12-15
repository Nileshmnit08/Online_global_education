import { z } from 'zod';

// Mirrors the API DTOs: RegisterDto, LoginDto, ResetPasswordDto.
export const MOBILE = /^\+?[0-9\s\-()]{7,20}$/;

// Messages are dictionary keys (src/i18n/messages); forms show them in the visitor's language with t.maybe.
export const loginSchema = z.object({
  identifier: z.string().trim().min(3, 'validation.identifier').max(255),
  password: z.string().min(1, 'validation.password').max(128),
});
export type LoginValues = z.infer<typeof loginSchema>;

export const REGISTER_ROLES = ['STUDENT', 'TUTOR', 'PARENT'] as const;

export const registerSchema = z
  .object({
    role: z.enum(REGISTER_ROLES),
    fullName: z.string().trim().min(2, 'validation.fullName').max(150),
    email: z.string().trim().pipe(z.email('validation.email').max(255)),
    mobileNumber: z
      .string()
      .trim()
      .refine((v) => v === '' || MOBILE.test(v), 'validation.mobile'),
    password: z.string().min(8, 'validation.passwordLength').max(128),
    confirmPassword: z.string(),
    consent: z.boolean().refine((v) => v, 'validation.consent'),
  })
  .refine((v) => v.password === v.confirmPassword, {
    path: ['confirmPassword'],
    message: 'validation.passwordsMatch',
  });
export type RegisterValues = z.infer<typeof registerSchema>;

export function splitName(fullName: string) {
  const [firstName, ...rest] = fullName.trim().split(/\s+/);
  return { firstName, lastName: rest.join(' ') || undefined, displayName: fullName.trim() };
}
