
import { doc, getDoc } from "firebase/firestore";
import { db } from "../firebase";

export const RENTOCAR_PRICING_DOCUMENT_ID = "pricing_rentocar";

const number = (value, fallback = 0) => {
  if (value === null || value === undefined || value === "") return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const asDate = (value) => {
  if (!value) return null;

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }

  if (typeof value?.toDate === "function") {
    try {
      const date = value.toDate();
      return date instanceof Date && !Number.isNaN(date.getTime())
        ? date
        : null;
    } catch {
      return null;
    }
  }

  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const dayStart = (value) =>
  new Date(value.getFullYear(), value.getMonth(), value.getDate());

const addDays = (value, days) => {
  const result = new Date(value);
  result.setDate(result.getDate() + days);
  return result;
};

const sameOrAfter = (a, b) => dayStart(a) >= dayStart(b);
const sameOrBefore = (a, b) => dayStart(a) <= dayStart(b);
const active = (item) => item?.isActive !== false;
const asArray = (value) => (Array.isArray(value) ? value : []);

const parsePackages = (items = []) =>
  asArray(items).map((item, index) => ({
    ...item,
    id: String(item?.id || `package_${index}`),
    name: String(item?.name || `Package ${index + 1}`),
    includedKm:
      item?.includedKm === null || item?.includedKm === undefined
        ? null
        : Math.max(0, number(item.includedKm)),
    unlimitedKm: item?.unlimitedKm === true,
    isActive: active(item),
    hourlyRate: Math.max(0, number(item?.hourlyRate)),
    dailyRate: Math.max(0, number(item?.dailyRate)),
    extraKmRate: Math.max(0, number(item?.extraKmRate)),
  }));

const parseProfile = (id, data = {}) => {
  const sharedPackages = data.kmPackages || data.packages || [];

  return {
    ...data,
    id,
    tenantId: String(data.tenantId || ""),
    name: String(data.name || id),
    currency: String(data.currency || "INR"),
    isActive: active(data),

    hourlyPackages: parsePackages(
      data.hourlyPackages?.length ? data.hourlyPackages : sharedPackages
    ),

    dailyPackages: parsePackages(
      data.dailyPackages?.length ? data.dailyPackages : sharedPackages
    ),

    specialRates: asArray(data.specialRates).map((rate, index) => ({
      ...rate,
      id: String(rate?.id || `special_${index}`),
      startDate: asDate(rate?.startDate),
      endDate: asDate(rate?.endDate || rate?.startDate),
      isActive: active(rate),
      hourlyPrices: rate?.hourlyPrices || rate?.hourly || {},
      dailyPrices: rate?.dailyPrices || rate?.daily || {},
      extraKmRate:
        rate?.extraKmRate === null || rate?.extraKmRate === undefined
          ? null
          : Math.max(0, number(rate.extraKmRate)),
    })),

    minimumHoursByPackageId: data.minimumHoursByPackageId || {},
    minimumDaysByPackageId: data.minimumDaysByPackageId || {},
    extraHourRateByPackageId: data.extraHourRateByPackageId || {},
    securityDeposit: data.securityDeposit || {},
  };
};

const parseConfigItems = (config, key) =>
  asArray(config?.[key]).filter(active);

export async function loadWebsitePricing({
  tenantId,
  pricingProfileId,
  forceRefresh = false,
}) {
  if (!tenantId || !pricingProfileId) {
    throw new Error("Tenant ID and pricing profile are required.");
  }

  // Retained for compatibility with existing callers.
  void forceRefresh;

  const [configSnapshot, profileSnapshot] = await Promise.all([
    getDoc(
      doc(
        db,
        "tenants",
        tenantId,
        "pricing",
        RENTOCAR_PRICING_DOCUMENT_ID
      )
    ),

    getDoc(
      doc(
        db,
        "tenants",
        tenantId,
        "pricingProfiles",
        pricingProfileId
      )
    ),
  ]);

  if (!configSnapshot.exists()) {
    throw new Error("RentoCar pricing configuration was not found.");
  }

  if (!profileSnapshot.exists()) {
    throw new Error(
      "The pricing profile assigned to this car was not found."
    );
  }

  const config = configSnapshot.data() || {};

  const profile = parseProfile(
    profileSnapshot.id,
    profileSnapshot.data() || {}
  );

  if (profile.tenantId && profile.tenantId !== tenantId) {
    throw new Error("Pricing profile belongs to a different tenant.");
  }

  // Missing isActive means enabled; explicit false disables pricing.
  if (!active(config) || !profile.isActive) {
    throw new Error("Pricing is currently inactive for this vehicle.");
  }

  return {
    id: configSnapshot.id,
    isActive: active(config),
    profile,
    addOns: parseConfigItems(config, "addOns"),
    protectionPlans: parseConfigItems(config, "protectionPlans"),
    discounts: parseConfigItems(config, "discounts"),
    taxes: parseConfigItems(config, "taxes"),
    extraCharges: parseConfigItems(config, "extraCharges"),
    cancellationRules: parseConfigItems(config, "cancellationRules"),
  };
}

export function getPackagesForRentalType(profile, rentalType) {
  if (!profile || !["hourly", "daily"].includes(rentalType)) {
    return [];
  }

  const source =
    rentalType === "hourly"
      ? profile.hourlyPackages
      : profile.dailyPackages;

  return asArray(source).filter((item) => {
    if (!active(item)) return false;

    const rate =
      rentalType === "hourly" ? item.hourlyRate : item.dailyRate;

    return Number.isFinite(Number(rate)) && Number(rate) >= 0;
  });
}

function specialRateForDate(profile, date) {
  return (
    asArray(profile.specialRates).find(
      (rate) =>
        active(rate) &&
        rate.startDate &&
        rate.endDate &&
        sameOrAfter(date, rate.startDate) &&
        sameOrBefore(date, rate.endDate)
    ) || null
  );
}

function specialRateForRange(profile, pickup, returned) {
  return (
    asArray(profile.specialRates).find((rate) => {
      if (!active(rate) || !rate.startDate || !rate.endDate) {
        return false;
      }

      let cursor = dayStart(pickup);
      const last = dayStart(returned);

      while (cursor <= last) {
        if (
          sameOrAfter(cursor, rate.startDate) &&
          sameOrBefore(cursor, rate.endDate)
        ) {
          return true;
        }

        cursor = addDays(cursor, 1);
      }

      return false;
    }) || null
  );
}

function packagePrice(profile, pkg, rentalType, date) {
  const special = specialRateForDate(profile, date);

  const prices =
    rentalType === "hourly"
      ? special?.hourlyPrices
      : special?.dailyPrices;

  const override = prices?.[pkg.id];

  if (
    override !== null &&
    override !== undefined &&
    override !== "" &&
    Number.isFinite(Number(override)) &&
    Number(override) >= 0
  ) {
    return Number(override);
  }

  return rentalType === "hourly"
    ? number(pkg.hourlyRate)
    : number(pkg.dailyRate);
}

function extraKmRate(profile, pkg, pickup) {
  const special = specialRateForDate(profile, pickup);

  if (
    special?.extraKmRate !== null &&
    special?.extraKmRate !== undefined &&
    Number.isFinite(Number(special.extraKmRate)) &&
    Number(special.extraKmRate) >= 0
  ) {
    return Number(special.extraKmRate);
  }

  return number(pkg.extraKmRate);
}

function resolvePackage(profile, rentalType, selectedPackageId) {
  const packages = getPackagesForRentalType(profile, rentalType);

  if (!packages.length) {
    throw new Error(
      `No active ${rentalType} KM packages are configured.`
    );
  }

  const selected = packages.find(
    (item) => item.id === String(selectedPackageId || "")
  );

  if (selected) return selected;

  return packages.find((item) => !item.unlimitedKm) || packages[0];
}

function calculateDuration(pickup, returned) {
  const totalMinutes = Math.floor(
    (returned.getTime() - pickup.getTime()) / 60000
  );

  if (totalMinutes <= 0) {
    throw new Error("Return time must be after pickup time.");
  }

  return {
    totalMinutes,
    totalHours: totalMinutes / 60,
    fullDays: Math.floor(totalMinutes / 1440),
    remainingMinutes: totalMinutes % 1440,
  };
}

function calculateRentalPrice(
  profile,
  pkg,
  rentalType,
  pickup,
  rentalDays,
  duration
) {
  if (rentalType === "hourly") {
    const hours = Math.max(
      1,
      Math.ceil(duration.totalMinutes / 60)
    );

    return packagePrice(profile, pkg, "hourly", pickup) * hours;
  }

  let total = 0;

  for (let index = 0; index < rentalDays; index += 1) {
    total += packagePrice(
      profile,
      pkg,
      "daily",
      addDays(pickup, index)
    );
  }

  return total;
}

function calculateDiscount(discount, subtotal, rentalDays, pickup) {
  if (!discount || !active(discount)) return 0;

  if (subtotal < number(discount.minimumBookingAmount)) {
    return 0;
  }

  if (
    discount.minimumRentalDays !== null &&
    discount.minimumRentalDays !== undefined &&
    rentalDays < number(discount.minimumRentalDays)
  ) {
    return 0;
  }

  const validFrom = asDate(discount.validFrom);
  const validUntil = asDate(discount.validUntil);

  if (validFrom && dayStart(pickup) < dayStart(validFrom)) {
    return 0;
  }

  if (validUntil && dayStart(pickup) > dayStart(validUntil)) {
    return 0;
  }

  const weekdays = Array.isArray(discount.applicableWeekdays)
    ? discount.applicableWeekdays.map(Number)
    : [];

  // Flutter DateTime weekday: Monday=1 ... Sunday=7.
  const flutterWeekday =
    pickup.getDay() === 0 ? 7 : pickup.getDay();

  if (weekdays.length && !weekdays.includes(flutterWeekday)) {
    return 0;
  }

  let amount = 0;

  if (discount.type === "percentage") {
    amount = subtotal * number(discount.percentage) / 100;
  } else if (discount.type === "fixedAmount") {
    amount = number(discount.fixedAmount);
  }

  if (
    discount.maximumDiscount !== null &&
    discount.maximumDiscount !== undefined
  ) {
    amount = Math.min(
      amount,
      number(discount.maximumDiscount)
    );
  }

  return Math.max(0, Math.min(amount, subtotal));
}

function calculateTaxes(
  taxes,
  {
    rentalPrice,
    extraKmCharge,
    addOnTotal,
    protectionTotal,
    extraTimeCharge,
    discountAmount,
  }
) {
  let inclusiveTaxAmount = 0;
  let exclusiveTaxAmount = 0;

  for (const tax of asArray(taxes)) {
    if (!active(tax) || number(tax.percentage) <= 0) {
      continue;
    }

    let taxable = 0;

    if (tax.appliesToRental !== false) {
      taxable += rentalPrice;
    }

    if (tax.appliesToExtraKm !== false) {
      taxable += extraKmCharge;
    }

    if (tax.appliesToAddOns !== false) {
      taxable += addOnTotal;
    }

    if (tax.appliesToProtection !== false) {
      taxable += protectionTotal;
    }

    if (tax.appliesToExtraCharges !== false) {
      taxable += extraTimeCharge;
    }

    taxable = Math.max(0, taxable - discountAmount);

    const rate = number(tax.percentage);

    if (rate <= 0) continue;

    if (tax.isInclusive === true) {
      inclusiveTaxAmount +=
        taxable - taxable / (1 + rate / 100);
    } else {
      exclusiveTaxAmount += taxable * rate / 100;
    }
  }

  return {
    inclusiveTaxAmount,
    exclusiveTaxAmount,
    taxAmount: inclusiveTaxAmount + exclusiveTaxAmount,
  };
}

export function calculateWebsitePrice({
  pricing,
  pickupDateTime,
  returnDateTime,
  rentalType = "daily",
  selectedKmPackageId,
  plannedKm = 0,
  selectedAddOns = [],
  selectedProtectionId = "",
  selectedDiscountId = "",
  includeSecurityDeposit = true,
}) {
  const pickup = asDate(pickupDateTime);
  const returned = asDate(returnDateTime);

  if (!pickup || !returned || returned <= pickup) {
    throw new Error(
      "Select a valid pickup and return date/time."
    );
  }

  if (!["hourly", "daily"].includes(rentalType)) {
    throw new Error(
      "Rental type must be hourly or daily."
    );
  }

  const profile = pricing?.profile;

  if (
    pricing?.isActive === false ||
    !profile ||
    !active(profile)
  ) {
    throw new Error("Pricing is not active.");
  }

  const packages = getPackagesForRentalType(
    profile,
    rentalType
  );

  if (!packages.length) {
    throw new Error(
      `This car does not support ${rentalType} rentals.`
    );
  }

  const pkg = resolvePackage(
    profile,
    rentalType,
    selectedKmPackageId
  );

  const duration = calculateDuration(pickup, returned);

  let rentalDays = 1;
  let extraHours = 0;
  let extraMinutes = 0;
  let minimumHours = 1;
  let minimumDays = 1;

  if (rentalType === "hourly") {
    minimumHours = Math.max(
      1,
      number(
        profile.minimumHoursByPackageId?.[pkg.id],
        1
      )
    );

    duration.totalMinutes = Math.max(
      duration.totalMinutes,
      minimumHours * 60
    );

    duration.totalHours =
      duration.totalMinutes / 60;
  } else {
    minimumDays = Math.max(
      1,
      number(
        profile.minimumDaysByPackageId?.[pkg.id],
        1
      )
    );

    rentalDays = Math.max(
      1,
      duration.fullDays,
      minimumDays
    );

    // A sub-24-hour booking is covered by its first
    // daily block. For example, 25 hours = 1 daily
    // block + 1 extra hour.
    if (duration.fullDays > 0) {
      extraHours = Math.floor(
        duration.remainingMinutes / 60
      );

      extraMinutes =
        duration.remainingMinutes % 60;
    }
  }

  const rentalPrice = calculateRentalPrice(
    profile,
    pkg,
    rentalType,
    pickup,
    rentalDays,
    duration
  );

  const includedKm = pkg.unlimitedKm
    ? 0
    : rentalType === "daily"
      ? number(pkg.includedKm) * rentalDays
      : number(pkg.includedKm);

  const planned = Math.max(0, number(plannedKm));

  const extraKm = pkg.unlimitedKm
    ? 0
    : Math.max(0, planned - includedKm);

  const kmRate = extraKmRate(
    profile,
    pkg,
    pickup
  );

  const extraKmCharge = extraKm * kmRate;

  const configuredExtraHourRate = Math.max(
    0,
    number(
      profile.extraHourRateByPackageId?.[pkg.id]
    )
  );

  const billableExtraHours =
    extraHours + (extraMinutes > 0 ? 1 : 0);

  const extraTimeCharge =
    rentalType === "daily"
      ? billableExtraHours * configuredExtraHourRate
      : 0;

  // Add-ons
  let addOnTotal = 0;

  const selectedAddOnDetails = asArray(selectedAddOns)
    .map((selection) => {
      const addOn = asArray(pricing?.addOns).find(
        (item) =>
          item.id === selection?.id &&
          active(item)
      );

      if (!addOn) return null;

      let quantity = Math.max(
        0,
        Math.floor(number(selection.quantity, 1))
      );

      if (
        addOn.maxQuantity !== null &&
        addOn.maxQuantity !== undefined
      ) {
        quantity = Math.min(
          quantity,
          Math.max(0, number(addOn.maxQuantity))
        );
      }

      if (quantity <= 0) return null;

      const unitPrice = Math.max(
        0,
        number(addOn.price)
      );

      const amount =
        unitPrice *
        quantity *
        (addOn.isPerDay === true ? rentalDays : 1);

      addOnTotal += amount;

      return {
        id: addOn.id,
        name: addOn.name || addOn.title || "Add-on",
        quantity,
        unitPrice,
        isPerDay: addOn.isPerDay === true,
        amount,
      };
    })
    .filter(Boolean);

  // Protection plan
  const protection = asArray(
    pricing?.protectionPlans
  ).find(
    (item) =>
      item.id === selectedProtectionId &&
      active(item)
  ) || null;

  const protectionTotal = protection
    ? Math.max(0, number(protection.price)) *
      (protection.isPerDay === true ? rentalDays : 1)
    : 0;

  // Discount
  const discount = asArray(
    pricing?.discounts
  ).find(
    (item) =>
      item.id === selectedDiscountId &&
      active(item)
  ) || null;

  const subtotal =
    rentalPrice +
    extraKmCharge +
    extraTimeCharge +
    addOnTotal +
    protectionTotal;

  const discountAmount = calculateDiscount(
    discount,
    subtotal,
    rentalDays,
    pickup
  );

  const taxableAmount = Math.max(
    0,
    subtotal - discountAmount
  );

  // Taxes
  const taxBreakdown = calculateTaxes(
    pricing?.taxes,
    {
      rentalPrice,
      extraKmCharge,
      addOnTotal,
      protectionTotal,
      extraTimeCharge,
      discountAmount,
    }
  );

  // Security deposit
  const depositConfig =
    profile.securityDeposit || {};

  const depositType = String(
    depositConfig.type || "none"
  );

  const monetaryDeposit = [
    "cash",
    "online",
    "bankTransfer",
  ].includes(depositType);

  const securityDeposit =
    includeSecurityDeposit && monetaryDeposit
      ? Math.max(0, number(depositConfig.amount))
      : 0;

  // Inclusive tax is already inside configured prices.
  // Only exclusive tax is added to the payable amount.
  const total =
    taxableAmount +
    taxBreakdown.exclusiveTaxAmount;

  const amountPayable =
    total + securityDeposit;

  return {
    pricingProfileId: profile.id,
    pricingProfileName: profile.name,
    pricingVersion: number(profile.pricingVersion, 0),

    rentalType,

    specialPricingRuleId:
      specialRateForRange(
        profile,
        pickup,
        returned
      )?.id || null,

    selectedKmPackageId: pkg.id,
    selectedKmPackageName: pkg.name,

    includedKm,
    plannedKm: planned,
    actualKm: 0,
    extraKm,
    unlimitedKm: pkg.unlimitedKm === true,
    extraKmRate: kmRate,

    rentalDays,
    durationHours: duration.totalHours,
    durationMinutes: duration.totalMinutes,

    minimumHours,
    minimumDays,

    fullDays: duration.fullDays,
    extraHours,
    extraMinutes,

    rentalPrice,
    extraKmCharge,
    extraTimeCharge,

    addOnTotal,
    selectedAddOns: selectedAddOnDetails,

    protectionPlanId: protection?.id || "",
    protectionPlanName: protection?.name || "",
    protectionTotal,

    discountId: discount?.id || "",
    discountCode: discount?.code || "",
    discountAmount,

    taxableAmount,

    inclusiveTaxAmount:
      taxBreakdown.inclusiveTaxAmount,

    exclusiveTaxAmount:
      taxBreakdown.exclusiveTaxAmount,

    taxAmount: taxBreakdown.taxAmount,

    securityDeposit,
    securityDepositType: depositType,

    total,
    amountPayable,
    subtotal,
  };
}
