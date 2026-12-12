import { z } from 'zod';

// Mirrors the API DTOs: RegisterDto, LoginDto, ResetPasswordDto.
const MOBILE = /^\+?[0-9\s\-()]{7,20}$/;

export const loginSchema = z.object({
  identifier: z.string().trim().min(3, 'Enter your email or mobile number').max(255),
  password: z.string().min(1, 'Enter your password').max(128),
});
export type LoginValues = z.infer<typeof loginSchema>;

export const REGISTER_ROLES = ['STUDENT', 'TUTOR', 'PARENT'] as const;

export const registerSchema = z
  .object({
    role: z.enum(REGISTER_ROLES),
    fullName: z.string().trim().min(2, 'Enter your full name').max(150),
    email: z.string().trim().pipe(z.email('Enter a valid email address').max(255)),
    mobileNumber: z
      .string()
      .trim()
      .refine((v) => v === '' || MOBILE.test(v), 'Enter a valid mobile number'),
    password: z.string().min(8, 'Use at least 8 characters').max(128),
    confirmPassword: z.string(),
    consent: z.boolean().refine((v) => v, 'Accept the terms and privacy policy to continue'),
  })
  .refine((v) => v.password === v.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match',
  });
export type RegisterValues = z.infer<typeof registerSchema>;

export function splitName(fullName: string) {
  const [firstName, ...rest] = fullName.trim().split(/\s+/);
  return { firstName, lastName: rest.join(' ') || undefined, displayName: fullName.trim() };
}
