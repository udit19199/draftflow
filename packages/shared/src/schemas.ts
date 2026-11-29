import { z } from 'zod';

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const SUPPORTED_UPLOAD_EXTENSIONS = ['.md', '.txt', '.docx'] as const;

export const switchUserSchema = z.object({
  userId: z.string().min(1),
});

export const createDocumentSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  content: z.unknown().optional(),
});

export const updateDocumentSchema = z.object({
  version: z.number().int().positive(),
  title: z.string().trim().min(1).max(200).optional(),
  content: z.unknown().optional(),
});

export const createShareSchema = z.object({
  userId: z.string().min(1),
  role: z.enum(['viewer', 'editor']),
});

export const updateShareSchema = z.object({
  role: z.enum(['viewer', 'editor']),
});

export type SwitchUserInput = z.infer<typeof switchUserSchema>;
export type CreateDocumentInput = z.infer<typeof createDocumentSchema>;
export type UpdateDocumentInput = z.infer<typeof updateDocumentSchema>;
export type CreateShareInput = z.infer<typeof createShareSchema>;
export type UpdateShareInput = z.infer<typeof updateShareSchema>;
