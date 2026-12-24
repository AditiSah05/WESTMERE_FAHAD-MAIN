/** Shared pricing & discount calculation helpers (never typed manually). */
export function calcDiscountPercent(originalPrice: number, salePrice: number): number {
  if (!Number.isFinite(originalPrice) || !Number.isFinite(salePrice)) return 0
  if (originalPrice <= 0 || salePrice <= 0 || salePrice >= originalPrice) return 0
  return Math.round(((originalPrice - salePrice) / originalPrice) * 100)
}

export function validateProductPrices(originalPrice: number, salePrice: number): string | null {
  if (!Number.isInteger(originalPrice) || !Number.isInteger(salePrice)) {
    return 'Prices must be whole numbers.'
  }
  if (salePrice <= 0 || originalPrice <= 0) {
    return 'Both original price and sale price must be greater than 0.'
  }
  if (salePrice > originalPrice) {
    return 'Sale price cannot exceed original price.'
  }
  return null
}
