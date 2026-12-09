import { z } from 'zod';

export const inspectionCodeInputSchema = z.object({
  code: z.string().regex(/^[A-Za-z0-9]{4,10}$/),
});

export const inspectionRejectInputSchema = z.object({
  reason: z.string().trim().min(5).max(280),
});

export const inspectionViewSchema = z.object({
  inspectionId: z.string().min(1),
  expiresAt: z.string().datetime(),
  proofs: z.array(
    z.object({
      id: z.string().min(1),
      url: z.string().url(),
      contentType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
    }),
  ),
});

export type InspectionView = z.infer<typeof inspectionViewSchema>;
