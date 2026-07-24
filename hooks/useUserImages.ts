"use client";

import { useCallback, useEffect, useState } from "react";
import { useUser } from "@/lib/supabase/useUser";
import { USER_IMAGES_BUCKET, compressImage, userImagePublicUrl } from "@/lib/images";

export type StoredImage = { path: string; url: string };
export type UserImagesError = "load" | "upload" | null;
export type UploadProgress = { done: number; total: number } | null;

const LIST_LIMIT = 200;

/** Shared list/upload/delete logic for a signed-in user's `user-images` library. */
export function useUserImages() {
  const { user, supabase } = useUser();
  const [images, setImages] = useState<StoredImage[]>([]);
  const [uploadProgress, setUploadProgress] = useState<UploadProgress>(null);
  const [error, setError] = useState<UserImagesError>(null);
  const [uploadFailures, setUploadFailures] = useState(0);

  const refresh = useCallback(async () => {
    if (!user || !supabase) return;
    const { data, error: listError } = await supabase.storage
      .from(USER_IMAGES_BUCKET)
      .list(user.id, {
        limit: LIST_LIMIT,
        sortBy: { column: "created_at", order: "desc" },
      });
    if (listError) {
      setError("load");
      return;
    }
    setImages(
      (data ?? [])
        .filter((f) => !f.name.startsWith("."))
        .map((f) => ({
          path: `${user.id}/${f.name}`,
          url: userImagePublicUrl(`${user.id}/${f.name}`),
        })),
    );
  }, [user, supabase]);

  useEffect(() => {
    if (user) refresh();
  }, [user, refresh]);

  const uploadFiles = useCallback(
    async (files: FileList | File[]) => {
      if (!user || !supabase) return;
      const list = Array.from(files);
      if (list.length === 0) return;

      setError(null);
      setUploadFailures(0);
      setUploadProgress({ done: 0, total: list.length });
      let failures = 0;
      for (let i = 0; i < list.length; i++) {
        try {
          const blob = await compressImage(list[i]);
          const path = `${user.id}/${crypto.randomUUID()}.webp`;
          const { error: uploadError } = await supabase.storage
            .from(USER_IMAGES_BUCKET)
            .upload(path, blob, { contentType: "image/webp" });
          if (uploadError) throw uploadError;
        } catch {
          failures += 1;
        }
        setUploadProgress({ done: i + 1, total: list.length });
      }
      await refresh();
      setUploadProgress(null);
      if (failures > 0) {
        setError("upload");
        setUploadFailures(failures);
      }
    },
    [user, supabase, refresh],
  );

  const deleteImage = useCallback(
    async (path: string) => {
      if (!supabase) return;
      await supabase.storage.from(USER_IMAGES_BUCKET).remove([path]);
      setImages((imgs) => imgs.filter((i) => i.path !== path));
    },
    [supabase],
  );

  return { images, uploadProgress, error, uploadFailures, refresh, uploadFiles, deleteImage };
}
