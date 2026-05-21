import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

/** Swap for Cloudinary or another CDN by mirroring this upload contract. */
const client =
  process.env.AWS_REGION && process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY
    ? new S3Client({
        region: process.env.AWS_REGION,
        credentials: {
          accessKeyId: process.env.AWS_ACCESS_KEY_ID,
          secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
        },
      })
    : null;

export async function uploadReportAsset(params: {
  key: string;
  body: Buffer;
  contentType: string;
}): Promise<string | null> {
  const bucket = process.env.AWS_S3_BUCKET;
  if (!client || !bucket) return null;
  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: params.key,
      Body: params.body,
      ContentType: params.contentType,
    })
  );
  const base = process.env.AWS_S3_PUBLIC_BASE_URL?.replace(/\/$/, "");
  if (base) return `${base}/${params.key}`;
  return `s3://${bucket}/${params.key}`;
}
