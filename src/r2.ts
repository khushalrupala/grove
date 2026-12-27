import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from "@aws-sdk/client-s3"
import type { Store } from "./store.js"

export function r2(
  account: string,
  Bucket: string,
  accessKeyId: string,
  secretAccessKey: string,
): Store {
  if (!/^[a-f0-9]{32}$/.test(account) || !/^[a-z0-9-]{3,63}$/.test(Bucket))
    throw Error("Invalid R2 configuration")
  const client = new S3Client({
    region: "auto",
    endpoint: "https://" + account + ".r2.cloudflarestorage.com",
    credentials: { accessKeyId, secretAccessKey },
    forcePathStyle: true,
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  })
  return {
    async get(Key) {
      try {
        const response = await client.send(new GetObjectCommand({ Bucket, Key }))
        if (!response.Body || !response.ETag) throw Error("Invalid storage response")
        return {
          bytes: Buffer.from(await response.Body.transformToByteArray()),
          tag: response.ETag,
        }
      } catch (error) {
        if (error instanceof S3ServiceException && error.name === "NoSuchKey") return
        throw error
      }
    },
    async put(Key, Body, tag) {
      try {
        await client.send(
          new PutObjectCommand({
            Bucket,
            Key,
            Body,
            ...(tag ? { IfMatch: tag } : { IfNoneMatch: "*" }),
          }),
        )
        return true
      } catch (error) {
        if (error instanceof S3ServiceException && error.$metadata.httpStatusCode === 412)
          return false
        throw error
      }
    },
  }
}
