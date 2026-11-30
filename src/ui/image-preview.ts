interface PreviewSource {
  src: string;
  srcset?: string;
  sizes?: string;
}

interface PreviewRequest extends PreviewSource {
  fallback?: string;
  ready?(src: string): void;
  failed?(): void;
}

const requests = new WeakMap<HTMLImageElement, symbol>();

export function clearImagePreview(image: HTMLImageElement) {
  requests.delete(image);
  image.removeAttribute('src');
  image.removeAttribute('srcset');
  image.removeAttribute('sizes');
}

function setSource(image: HTMLImageElement, { src, srcset, sizes }: PreviewSource) {
  if (srcset) {
    image.sizes = sizes ?? '';
    image.srcset = srcset;
  } else {
    image.removeAttribute('srcset');
    image.removeAttribute('sizes');
  }
  image.src = src;
}

export async function loadImagePreview(image: HTMLImageElement, request: PreviewRequest) {
  const id = Symbol();
  requests.set(image, id);
  // Keep the image's layout box while decoding the next selection.
  image.style.visibility = 'hidden';
  const { fallback, ready, failed } = request;
  const candidates =
    fallback && fallback !== request.src ? [request, { src: fallback }] : [request];
  for (const source of candidates) {
    setSource(image, source);
    const decoded = await image.decode().then(
      () => true,
      () => false,
    );
    if (requests.get(image) !== id) return;
    if (decoded) {
      image.style.removeProperty('visibility');
      ready?.(image.currentSrc);
      return;
    }
  }
  failed?.();
}
