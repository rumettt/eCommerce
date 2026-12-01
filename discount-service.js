const crypto = require("crypto");

const discountTypes = {
  PERCENTAGE: "percentage",
  FIXED: "fixed",
};

class DiscountService {
  constructor() {
    this.discounts = new Map();
  }

  createDiscount({
    code,
    type,
    value,
    minOrderAmount = 0,
    maxDiscount = null,
    usageLimit = null,
    startDate = new Date(),
    expiryDate,
    applicableProducts = [],
    isActive = true,
  }) {
    const normalizedCode = code?.trim().toUpperCase();

    if (!normalizedCode || normalizedCode.length < 3) {
      throw new Error("Discount code must contain at least 3 characters.");
    }

    if (this.discounts.has(normalizedCode)) {
      throw new Error("Discount code already exists.");
    }

    if (!Object.values(discountTypes).includes(type)) {
      throw new Error("Invalid discount type.");
    }

    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
      throw new Error("Discount value must be a positive number.");
    }

    if (type === discountTypes.PERCENTAGE && value > 100) {
      throw new Error("Percentage discount cannot exceed 100%.");
    }

    if (
      typeof minOrderAmount !== "number" ||
      !Number.isFinite(minOrderAmount) ||
      minOrderAmount < 0
    ) {
      throw new Error("Minimum order amount must be non-negative.");
    }

    if (
      maxDiscount !== null &&
      (typeof maxDiscount !== "number" ||
        !Number.isFinite(maxDiscount) ||
        maxDiscount <= 0)
    ) {
      throw new Error("Maximum discount must be a positive number.");
    }

    if (
      usageLimit !== null &&
      (!Number.isInteger(usageLimit) || usageLimit <= 0)
    ) {
      throw new Error("Usage limit must be a positive integer.");
    }

    const start = new Date(startDate);
    const expiry = expiryDate ? new Date(expiryDate) : null;

    if (Number.isNaN(start.getTime())) {
      throw new Error("Invalid start date.");
    }

    if (expiry && Number.isNaN(expiry.getTime())) {
      throw new Error("Invalid expiry date.");
    }

    if (expiry && expiry <= start) {
      throw new Error("Expiry date must be after start date.");
    }

    const discount = {
      id: crypto.randomUUID(),
      code: normalizedCode,
      type,
      value,
      minOrderAmount,
      maxDiscount,
      usageLimit,
      usageCount: 0,
      startDate: start,
      expiryDate: expiry,
      applicableProducts: [...new Set(applicableProducts)],
      isActive,
      createdAt: new Date(),
    };

    this.discounts.set(normalizedCode, discount);

    return { ...discount };
  }

  getDiscount(code) {
    const discount = this.discounts.get(code?.trim().toUpperCase());

    return discount ? { ...discount } : null;
  }

  validateDiscount(code, order) {
    const discount = this.getDiscount(code);

    if (!discount) {
      throw new Error("Discount code does not exist.");
    }

    const now = new Date();

    if (!discount.isActive) {
      throw new Error("This discount is inactive.");
    }

    if (now < discount.startDate) {
      throw new Error("This discount is not yet available.");
    }

    if (discount.expiryDate && now > discount.expiryDate) {
      throw new Error("This discount has expired.");
    }

    if (
      discount.usageLimit !== null &&
      discount.usageCount >= discount.usageLimit
    ) {
      throw new Error("Discount usage limit reached.");
    }

    if (
      !order ||
      typeof order.total !== "number" ||
      !Number.isFinite(order.total) ||
      order.total <= 0
    ) {
      throw new Error("Invalid order total.");
    }

    if (order.total < discount.minOrderAmount) {
      throw new Error(`Minimum order amount is ${discount.minOrderAmount}.`);
    }

    if (discount.applicableProducts.length > 0) {
      const productIds = new Set(
        (order.items || []).map((item) => item.productId),
      );

      const hasEligibleProduct = discount.applicableProducts.some((id) =>
        productIds.has(id),
      );

      if (!hasEligibleProduct) {
        throw new Error("No eligible products in this order.");
      }
    }

    return {
      valid: true,
      discount,
    };
  }

  calculateDiscount(code, order) {
    const { discount } = this.validateDiscount(code, order);

    let discountAmount;

    if (discount.type === discountTypes.PERCENTAGE) {
      discountAmount = (order.total * discount.value) / 100;
    } else {
      discountAmount = discount.value;
    }

    if (discount.maxDiscount !== null) {
      discountAmount = Math.min(discountAmount, discount.maxDiscount);
    }

    discountAmount = Math.min(discountAmount, order.total);

    const finalTotal = Math.max(0, order.total - discountAmount);

    return {
      code: discount.code,
      originalTotal: order.total,
      discountAmount: Number(discountAmount.toFixed(2)),
      finalTotal: Number(finalTotal.toFixed(2)),
      savingsPercentage: Number(
        ((discountAmount / order.total) * 100).toFixed(2),
      ),
    };
  }

  redeemDiscount(code, order) {
    const normalizedCode = code?.trim().toUpperCase();
    const { discount } = this.validateDiscount(normalizedCode, order);

    const calculation = this.calculateDiscount(normalizedCode, order);

    const storedDiscount = this.discounts.get(normalizedCode);

    // Increment usage only after successful validation.
    storedDiscount.usageCount += 1;

    return {
      ...calculation,
      redeemed: true,
      remainingUses:
        storedDiscount.usageLimit === null
          ? null
          : Math.max(0, storedDiscount.usageLimit - storedDiscount.usageCount),
    };
  }

  deactivateDiscount(code) {
    const normalizedCode = code?.trim().toUpperCase();
    const discount = this.discounts.get(normalizedCode);

    if (!discount) {
      throw new Error("Discount code not found.");
    }

    discount.isActive = false;

    return { ...discount };
  }

  deleteDiscount(code) {
    const normalizedCode = code?.trim().toUpperCase();

    if (!this.discounts.has(normalizedCode)) {
      throw new Error("Discount code not found.");
    }

    return this.discounts.delete(normalizedCode);
  }

  getAllDiscounts() {
    return Array.from(this.discounts.values()).map((discount) => ({
      ...discount,
    }));
  }
}

module.exports = {
  DiscountService,
  discountTypes,
};
