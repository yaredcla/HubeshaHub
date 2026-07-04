export function normalizeProduct(product, index = 0) {
  const id = product?.id ? String(product.id) : "";
  const slug = product?.slug ? String(product.slug) : "";
  const images = Array.isArray(product?.images) ? product.images.filter((image) => image?.url) : [];

  return {
    ...product,
    id,
    slug,
    images,
    variants: Array.isArray(product?.variants) ? product.variants : [],
    _listKey: id || `${slug || "product"}-${index}`
  };
}

export function normalizeProducts(products = []) {
  return products.map((product, index) => normalizeProduct(product, index));
}

export function productImages(product) {
  const images = Array.isArray(product?.images) ? product.images : [];
  return images
    .filter((image) => image?.url)
    .map((image, index) => ({
      id: image.id ? String(image.id) : `${product?._listKey || product?.id || "image"}-${index}`,
      url: image.url,
      alt: image.alt || product?.name || "Product image"
    }));
}
