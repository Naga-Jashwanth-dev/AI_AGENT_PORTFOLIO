import { del, put } from '@vercel/blob'
import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { canAccessAdmin } from '@/lib/auth/admin-policy'
import { getCurrentAccount } from '@/lib/auth/admin'
import { db } from '@/lib/db'
import { recordAgentActivity } from '@/lib/agent-activity'
import { userProfiles } from '@/lib/db/schema'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const profileSchema = z.object({
  phoneNumber: z.string()
    .trim()
    .min(7)
    .max(30)
    .regex(/^\+?[0-9().\s-]+$/)
    .refine((value) => {
      const digits = value.replace(/\D/g, '').length
      return digits >= 7 && digits <= 15
    })
    .optional(),
  gender: z.enum(['male', 'female']).nullable().optional(),
}).strict()

export async function GET() {
  const current = await getCurrentAccount()
  const userId = current.account?.id
  if (!current.authenticated || !userId) {
    return NextResponse.json({ error: 'Sign in to view your account details.' }, { status: 401 })
  }

  try {
    const isAdmin = canAccessAdmin(current.account)
    const [profile] = isAdmin
      ? [undefined]
      : await db
        .select({
          phoneNumber: userProfiles.phoneNumber,
          gender: userProfiles.gender,
          profileImagePath: userProfiles.profileImagePath,
        })
        .from(userProfiles)
        .where(eq(userProfiles.userId, userId))
        .limit(1)

    return NextResponse.json({
      profile: {
        name: current.account.name,
        email: current.account.email,
        role: isAdmin ? 'Administrator' : 'User',
        createdAt: current.account.createdAt.toISOString(),
        phoneNumber: isAdmin ? null : profile?.phoneNumber ?? null,
        gender: profile?.gender === 'male' || profile?.gender === 'female' ? profile.gender : null,
        profileImageUrl: profile?.profileImagePath ? '/api/account/profile/image' : null,
        isAdmin: canAccessAdmin(current.account),
      },
    })
  } catch (error) {
    console.error('Account details could not be loaded:', error)
    return NextResponse.json({ error: 'Account details could not be loaded. Please try again.' }, { status: 500 })
  }
}

const maxProfileImageBytes = 5 * 1024 * 1024
const profileImageTypes = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
} as const

export async function PUT(request: Request) {
  const current = await getCurrentAccount()
  const userId = current.account?.id
  const isAdmin = canAccessAdmin(current.account)
  if (!current.authenticated || !userId) {
    return NextResponse.json({ error: 'Sign in before saving your profile.' }, { status: 401 })
  }

  const contentLength = Number(request.headers.get('content-length') ?? 0)
  if (contentLength > maxProfileImageBytes + 64 * 1024) {
    return NextResponse.json({ error: 'Choose an image smaller than 5 MB.' }, { status: 413 })
  }

  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return NextResponse.json({ error: 'Enter valid profile settings.' }, { status: 400 })
  }

  const gender = String(form.get('gender') ?? '')
  const parsed = profileSchema.safeParse({
    ...(!isAdmin ? { phoneNumber: String(form.get('phoneNumber') ?? '').trim() } : {}),
    gender: gender || null,
  })
  if (!parsed.success || (!isAdmin && !parsed.data.phoneNumber)) {
    return NextResponse.json({ error: 'Enter a valid phone number with 7 to 15 digits.' }, { status: 400 })
  }

  const submittedImage = form.get('profileImage')
  const imageEntry = submittedImage instanceof File && submittedImage.size === 0 && !submittedImage.name
    ? null
    : submittedImage
  if (imageEntry !== null && !(imageEntry instanceof File)) {
    return NextResponse.json({ error: 'Choose a valid profile image.' }, { status: 400 })
  }
  if (imageEntry instanceof File && (
    !Object.hasOwn(profileImageTypes, imageEntry.type)
    || imageEntry.size === 0
    || imageEntry.size > maxProfileImageBytes
  )) {
    return NextResponse.json({ error: 'Choose a JPG, PNG, or WebP image smaller than 5 MB.' }, { status: 400 })
  }
  const profileImageStoreId = process.env.PROFILE_BLOB_STORE_ID?.trim()
  const hasProfileBlobCredentials = Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim())
  if (imageEntry instanceof File && !hasProfileBlobCredentials) {
    return NextResponse.json({ error: 'Private profile image storage is unavailable. Please try again later.' }, { status: 503 })
  }

  let uploadedPath: string | undefined
  let profileSaved = false
  let saveStage = 'profile lookup'
  try {
    const [existingProfile] = await db
      .select({
        phoneNumber: userProfiles.phoneNumber,
        profileImagePath: userProfiles.profileImagePath,
      })
      .from(userProfiles)
      .where(eq(userProfiles.userId, userId))
      .limit(1)

    if (imageEntry instanceof File) {
      saveStage = 'profile image upload'
      const extension = profileImageTypes[imageEntry.type as keyof typeof profileImageTypes]
      const blob = await put(`profile-images/${userId}/${randomUUID()}.${extension}`, imageEntry, {
        access: 'private',
        ...(profileImageStoreId ? { storeId: profileImageStoreId } : {}),
        addRandomSuffix: false,
        contentType: imageEntry.type,
      })
      uploadedPath = blob.pathname
    }

    saveStage = 'profile database update'
    const phoneNumber = isAdmin ? existingProfile?.phoneNumber ?? '' : parsed.data.phoneNumber!
    await db
      .insert(userProfiles)
      .values({
        userId,
        phoneNumber,
        gender: parsed.data.gender ?? null,
        profileImagePath: uploadedPath ?? existingProfile?.profileImagePath ?? null,
      })
      .onConflictDoUpdate({
        target: userProfiles.userId,
        set: {
          ...(!isAdmin ? { phoneNumber } : {}),
          gender: parsed.data.gender ?? null,
          ...(uploadedPath ? { profileImagePath: uploadedPath } : {}),
          updatedAt: new Date(),
        },
      })
    profileSaved = true

    if (uploadedPath && existingProfile?.profileImagePath) {
      try {
        await del(existingProfile.profileImagePath, profileImageStoreId ? { storeId: profileImageStoreId } : undefined)
      } catch (error) {
        console.error('Previous profile image could not be removed:', error)
      }
    }

    try {
      await recordAgentActivity({
        userId,
        eventType: 'account_profile_updated',
        summary: 'Updated account profile details.',
        details: {
          changedFields: [
            ...(!isAdmin ? ['phoneNumber'] : []),
            ...(parsed.data.gender ? ['gender'] : []),
            ...(uploadedPath ? ['profileImage'] : []),
          ],
        },
      })
    } catch (activityError) {
      console.error('Profile update activity could not be recorded:', activityError)
    }
    return NextResponse.json({
      saved: true,
      profile: {
        phoneNumber: isAdmin ? null : phoneNumber,
        gender: parsed.data.gender ?? null,
        profileImageUrl: uploadedPath || existingProfile?.profileImagePath ? '/api/account/profile/image' : null,
      },
    })
  } catch (error) {
    if (uploadedPath && !profileSaved) {
      try {
        await del(uploadedPath, profileImageStoreId ? { storeId: profileImageStoreId } : undefined)
      } catch (cleanupError) {
        console.error('New profile image could not be cleaned up:', cleanupError)
      }
    }
    console.error('Account profile could not be saved:', {
      stage: saveStage,
      name: error instanceof Error ? error.name : 'UnknownError',
      message: error instanceof Error ? error.message : 'Unknown error',
    })
    const errorMessage = saveStage === 'profile image upload'
      ? 'Profile image upload failed. Check Blob storage access and try again.'
      : 'Profile settings could not be saved. Please try again.'
    return NextResponse.json({ error: errorMessage }, { status: 500 })
  }
}
