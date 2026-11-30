export function parseTimeToMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

export function calcDurationHours(startTime: string, endTime: string): number {
  const start = parseTimeToMinutes(startTime);
  const end = parseTimeToMinutes(endTime);
  if (end <= start) return 0;
  return (end - start) / 60;
}

export function calcPaymentSummary(
  price: number,
  pricingType: 'hourly' | 'daily',
  durationHours: number,
) {
  const basePrice =
    pricingType === 'daily'
      ? price * Math.max(1, Math.ceil(durationHours / 8))
      : price * durationHours;
  const serviceFee = Math.round(basePrice * 0.08);
  const totalPrice = Math.round(basePrice + serviceFee);
  return {
    basePrice: Math.round(basePrice),
    serviceFee,
    totalPrice,
  };
}
