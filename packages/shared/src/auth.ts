import { z } from 'zod';

export const userRoleSchema = z.enum(['USER', 'ADMIN']);
export const userStatusSchema = z.enum(['ACTIVE', 'SUSPENDED']);

const emailSchema = z
  .string()
  .trim()
  .email()
  .max(254)
  .transform((email) => email.toLowerCase());

const usernameSchema = z
  .string()
  .trim()
  .min(3)
  .max(32)
  .regex(/^[a-zA-Z0-9_]+$/, 'Use letters, numbers, and underscores only.')
  .transform((username) => username.toLowerCase());

export const registerInputSchema = z.object({
  email: emailSchema,
  username: usernameSchema,
  password: z.string().min(12).max(128),
});

export const loginInputSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
});

export const publicUserSchema = z.object({
  id: z.string().min(1),
  publicId: z
    .string()
    .min(12)
    .max(24)
    .regex(/^[A-Za-z0-9_-]+$/),
  email: z.string().email(),
  username: z.string().min(3).max(32),
  displayName: z.string().min(1).max(60),
  avatar: z.string().url().nullable(),
  role: userRoleSchema,
  status: userStatusSchema,
  createdAt: z.string().datetime(),
  hasPin: z.boolean(),
});

export const authSessionSchema = z.object({
  accessToken: z.string().min(1),
  expiresIn: z.number().int().positive(),
  user: publicUserSchema,
});

export const setPinInputSchema = z.object({
  pin: z.string().regex(/^\d{4,6}$/, 'PIN must contain 4 to 6 digits.'),
});

export const changePinInputSchema = z.object({
  currentPin: z.string().regex(/^\d{4,6}$/, 'PIN must contain 4 to 6 digits.'),
  newPin: z.string().regex(/^\d{4,6}$/, 'PIN must contain 4 to 6 digits.'),
});

export const verifyPinInputSchema = z.object({
  pin: z.string().regex(/^\d{4,6}$/, 'PIN must contain 4 to 6 digits.'),
});

export type UserRole = z.infer<typeof userRoleSchema>;
export type UserStatus = z.infer<typeof userStatusSchema>;
export type RegisterInput = z.infer<typeof registerInputSchema>;
export type LoginInput = z.infer<typeof loginInputSchema>;
export type PublicUser = z.infer<typeof publicUserSchema>;
export type AuthSession = z.infer<typeof authSessionSchema>;
export type SetPinInput = z.infer<typeof setPinInputSchema>;
export type ChangePinInput = z.infer<typeof changePinInputSchema>;
export type VerifyPinInput = z.infer<typeof verifyPinInputSchema>;
