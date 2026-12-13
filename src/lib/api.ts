export async function apiFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (!headers.has('X-Requested-With')) {
    headers.set('X-Requested-With', 'RexLand');
  }

  return fetch(input, {
    ...init,
    credentials: 'include',
    headers,
  });
}

export async function readJsonSafe<T = Record<string, unknown>>(res: Response): Promise<T> {
  try {
    const text = await res.text();
    if (!text) return {} as T;
    return JSON.parse(text) as T;
  } catch {
    return {} as T;
  }
}

export function apiUploadFormDataWithProgress<T = unknown>(
  url: string,
  formData: FormData,
  onProgress?: (percent: number) => void,
): Promise<{ status: number; data: T }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.withCredentials = true;
    xhr.setRequestHeader('X-Requested-With', 'RexLand');

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && onProgress) {
        onProgress(Math.round((ev.loaded / ev.total) * 100));
      }
    };

    xhr.onload = () => {
      let data: T = {} as T;
      try {
        data = JSON.parse(xhr.responseText || '{}') as T;
      } catch {
        data = {} as T;
      }
      if (xhr.status === 413 && !(data as { error?: string }).error) {
        (data as { error?: string }).error =
          'El archivo supera el límite de tamaño de la conexión (máx. 250 MB).';
      }
      resolve({ status: xhr.status, data });
    };

    xhr.onerror = () => {
      reject(new Error('No se pudo conectar con el servidor de subida.'));
    };

    xhr.send(formData);
  });
}

export async function apiUploadMediaChunked<T = unknown>(params: {
  file: File;
  contentType: 'video' | 'audio';
  fields: Record<string, string>;
  thumbnailFile?: File | null;
  onProgress?: (percent: number) => void;
}): Promise<{ status: number; data: T }> {
  const CHUNK_BYTES = 4 * 1024 * 1024; // 4 MB chunks stay safely beneath proxy limits
  const totalChunks = Math.max(1, Math.ceil(params.file.size / CHUNK_BYTES));

  const initRes = await apiFetch('/api/videos/chunk-init', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contentType: params.contentType,
      totalSize: params.file.size,
      totalChunks,
      filename: params.file.name,
      mimeType: params.file.type,
    }),
  });
  const initData = await readJsonSafe<T & { uploadId?: string; error?: string }>(initRes);
  if (!initRes.ok || !initData.uploadId) {
    return { status: initRes.status, data: initData };
  }

  params.onProgress?.(2);

  for (let i = 0; i < totalChunks; i++) {
    const start = i * CHUNK_BYTES;
    const end = Math.min(params.file.size, start + CHUNK_BYTES);
    const slice = params.file.slice(start, end);
    const chunkFd = new FormData();
    chunkFd.append('chunk', slice, `part_${i}`);

    const chunkResult = await apiUploadFormDataWithProgress<T & { error?: string }>(
      `/api/videos/chunk/${encodeURIComponent(initData.uploadId)}/${i}`,
      chunkFd,
      (partPct) => {
        const overall = 2 + Math.round(((i + partPct / 100) / totalChunks) * 90);
        params.onProgress?.(Math.min(92, overall));
      },
    );

    if (chunkResult.status < 200 || chunkResult.status >= 300) {
      return chunkResult;
    }
  }

  const completeFd = new FormData();
  completeFd.append('uploadId', initData.uploadId);
  for (const [k, v] of Object.entries(params.fields)) {
    completeFd.append(k, v);
  }
  if (params.thumbnailFile) {
    completeFd.append(
      params.contentType === 'video' ? 'thumbnail' : 'image',
      params.thumbnailFile,
    );
  }

  const finalRes = await apiUploadFormDataWithProgress<T>(
    '/api/videos/chunk-complete',
    completeFd,
    (p) => {
      params.onProgress?.(Math.min(100, 92 + Math.round((p / 100) * 8)));
    },
  );
  if (finalRes.status >= 200 && finalRes.status < 300) {
    params.onProgress?.(100);
  }
  return finalRes;
}
