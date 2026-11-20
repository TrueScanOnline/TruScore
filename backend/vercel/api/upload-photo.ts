/**
 * Photo Upload API - Vercel Backend
 * Handles photo uploads from mobile app and stores them for global access
 * 
 * Endpoint: POST /api/upload-photo
 * 
 * Storage Options:
 * 1. Vercel Blob Storage (recommended) - requires @vercel/blob package
 * 2. Cloudinary (easy integration, free tier)
 * 3. AWS S3 (scalable, requires AWS account)
 * 4. Base64 in database (small images only, not recommended for production)
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { Readable } from 'stream';
import { v2 as cloudinary } from 'cloudinary';
import { savePhoto } from '../lib/database';
import { canonicalBarcodeForStorage } from '../lib/barcodeLookupKeys';
import { rejectConsumerPhotoUploadIfPolicyActive } from '../lib/mvpContributionInputPolicy';

function handleCORS(res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Rveel-Founder-Admin');
}

/**
 * Upload photo to cloud storage
 * Returns public URL for the uploaded photo
 */
async function uploadToCloudStorage(
  barcode: string,
  imageType: string,
  imageBase64: string,
  mimeType: string = 'image/jpeg'
): Promise<string> {
  try {
    // Option 1: Vercel Blob Storage (recommended)
    if (process.env.BLOB_READ_WRITE_TOKEN) {
      try {
        const { put } = await import('@vercel/blob');
        const buffer = Buffer.from(imageBase64, 'base64');
        const filename = `${barcode}/${imageType}_${Date.now()}.${mimeType.split('/')[1] || 'jpg'}`;
        // @vercel/blob typings expect Readable/stream-style bodies in this SDK version, not raw Buffer
        const body = Readable.from(buffer);

        const blob = await put(filename, body, {
          access: 'public',
          contentType: mimeType,
        });
        
        return blob.url;
      } catch (error) {
        console.warn('[PhotoUpload] Vercel Blob Storage failed, trying fallback:', error);
      }
    }
    
    // Option 2: Cloudinary (if configured)
    if (process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET) {
      try {
        cloudinary.config({
          cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
          api_key: process.env.CLOUDINARY_API_KEY,
          api_secret: process.env.CLOUDINARY_API_SECRET,
        });
        
        const result = await new Promise((resolve, reject) => {
          const uploadStream = cloudinary.uploader.upload_stream(
            {
              folder: `truescan/${barcode}`,
              public_id: `${imageType}_${Date.now()}`,
              resource_type: 'image',
            },
            (error: any, result: any) => {
              if (error) reject(error);
              else resolve(result);
            }
          );
          
          const buffer = Buffer.from(imageBase64, 'base64');
          uploadStream.end(buffer);
        });
        
        return (result as any).secure_url;
      } catch (error) {
        console.warn('[PhotoUpload] Cloudinary upload failed, trying fallback:', error);
      }
    }
    
    // Option 3: Store as base64 in database (fallback for small images)
    // Note: Not recommended for production, but works for development
    // For production, use Vercel Blob or Cloudinary
    const maxBase64Size = 5 * 1024 * 1024; // 5MB limit
    if (imageBase64.length < maxBase64Size) {
      // Return a data URL (can be stored in database)
      const dataUrl = `data:${mimeType};base64,${imageBase64}`;
      return dataUrl;
    }
    
    throw new Error('Image too large for base64 storage. Configure cloud storage (Vercel Blob or Cloudinary).');
  } catch (error) {
    console.error('[PhotoUpload] Error uploading to cloud storage:', error);
    throw error;
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  handleCORS(res);

  // Handle preflight
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    // Consumer photo upload blocked under MVP; ops admin header only on this legacy route.
    // B1 contribution photos use Evidence Authority authorize-evidence-image (Bearer + allowlist).
    const photoPolicy = rejectConsumerPhotoUploadIfPolicyActive({
      adminHeader: req.headers['x-rveel-founder-admin'],
      founderAdminToken: process.env.RVEEL_FOUNDER_ADMIN_TOKEN,
    });
    if (!photoPolicy.ok) {
      return res.status(photoPolicy.status).json({
        success: false,
        error: photoPolicy.error,
        policyVersion: photoPolicy.policyVersion,
      });
    }

    const { barcode, imageType, imageBase64, mimeType, userId } = req.body;

    if (!barcode || !imageBase64) {
      return res.status(400).json({
        success: false,
        error: 'Missing required fields: barcode, imageBase64',
      });
    }

    // Validate image size (max 10MB base64)
    const maxSize = 10 * 1024 * 1024; // 10MB
    if (imageBase64.length > maxSize) {
      return res.status(400).json({
        success: false,
        error: 'Image too large. Maximum size is 10MB.',
      });
    }

    const canonicalBarcode = canonicalBarcodeForStorage(String(barcode));

    // Upload to cloud storage
    let photoUrl: string;
    try {
      photoUrl = await uploadToCloudStorage(
        canonicalBarcode,
        imageType || 'front',
        imageBase64,
        mimeType || 'image/jpeg'
      );
    } catch (uploadError) {
      console.error('[PhotoUploadAPI] Upload failed:', uploadError);
      return res.status(500).json({
        success: false,
        error: 'Failed to upload photo to storage',
      });
    }

    // Store photo metadata in database
    try {
      await savePhoto({
        barcode: canonicalBarcode,
        imageType: imageType || 'front',
        photoUrl,
        photoData: imageBase64.length < 1024 * 1024 ? imageBase64 : undefined, // Store small images as base64
        userId: userId || undefined,
      });
    } catch (dbError) {
      console.warn('[PhotoUploadAPI] Database save failed (non-critical):', dbError);
      // Continue - photo was uploaded, just metadata save failed
    }

    return res.status(200).json({
      success: true,
      url: photoUrl,
      message: 'Photo uploaded successfully',
    });
  } catch (error) {
    console.error('[PhotoUploadAPI] Error:', error);
    return res.status(500).json({
      success: false,
      error: 'Internal server error',
    });
  }
}
