const isEnabled = (value: string | undefined) => value === "true";

export const features = {
  map: isEnabled(process.env.NEXT_PUBLIC_FEATURE_MAP),
  emergencyMap: isEnabled(process.env.NEXT_PUBLIC_FEATURE_EMERGENCY_MAP),
  telemedicine: isEnabled(process.env.NEXT_PUBLIC_FEATURE_TELEMEDICINE),
  pharmacyLocator: isEnabled(process.env.NEXT_PUBLIC_FEATURE_PHARMACY_LOCATOR),
};
