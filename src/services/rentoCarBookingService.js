
import {
  collection,
  doc,
  getDoc,
  getDocs,
  getDocsFromServer,
  query,
  where,
  orderBy,
  Timestamp,
  runTransaction,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "../firebase";

/**
 * RentoCar website data service.
 * Firestore paths:
 * tenants/{tenantId}/cars
 * tenants/{tenantId}/bookings
 * tenants/{tenantId}/branches
 */
export const RENTOCAR_TENANT_ID = "tenant_001";
export const RENTOCAR_BUSINESS_ID = RENTOCAR_TENANT_ID;

export const AVAILABILITY_BLOCKING_STATUSES = [
  "booking",
  "pickupPending",
  "pickup",
  "active",
  "returnPending",
  "returning",
  "return",
];

const tenantCollection = (tenantId, name) =>
  collection(db, "tenants", tenantId, name);

const numberOrZero = (value) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const toStringArray = (value) =>
  Array.isArray(value)
    ? value.map((item) => String(item || "").trim()).filter(Boolean)
    : [];

const isRentableCar = (car) => {
  const status = String(car.status || "available").trim().toLowerCase();

  return (
    car.isActive === true &&
    car.isAvailable === true &&
    !["maintenance", "inactive", "unavailable", "retired"].includes(status)
  );
};

export function mapCarDocument(snapshot) {
  const data = snapshot.data() || {};
  const name = String(data.name || "Vehicle").trim();
  const image = String(
    data.image || toStringArray(data.images)[0] || "/logo.png"
  );
  const images = toStringArray(data.images);

  return {
    id: snapshot.id,
    ...data,
    tenantId: String(data.tenantId || RENTOCAR_TENANT_ID),
    name,
    title: name,
    make: name,
    model: "",
    variant: "",
    type: String(data.type || "car"),
    vehicleType: String(data.type || "car"),
    fuel: String(data.fuel || "petrol"),
    fuelType: String(data.fuel || "petrol"),
    transmission: String(data.transmission || "manual"),
    seats: numberOrZero(data.seats) || 5,
    pricingProfileId: String(data.pricingProfileId || ""),
    pricePerDay: numberOrZero(data.pricePerDay),
    dailyRate: numberOrZero(data.pricePerDay),
    image,
    imageUrl: image,
    images: images.length ? images : image ? [image] : [],
    branchIds: toStringArray(data.branchIds),
    status: String(data.status || "available").toLowerCase(),
    isAvailable: data.isAvailable === true,
    isActive: data.isActive === true,
    isFeatured: data.isFeatured === true,
    location: String(data.location || data.city || "Pune, India"),
    businessId: String(data.tenantId || RENTOCAR_TENANT_ID),
    branchCode: toStringArray(data.branchIds)[0] || "",
  };
}

export async function fetchRentableVehicles({
  tenantId = RENTOCAR_TENANT_ID,
} = {}) {
  if (!tenantId) throw new Error("RentoCar tenant ID is missing.");

  const carsQuery = query(
    tenantCollection(tenantId, "cars"),
    where("isActive", "==", true)
  );

  const snapshot = await getDocs(carsQuery);

  return snapshot.docs
    .map(mapCarDocument)
    .filter((car) => car.tenantId === tenantId && isRentableCar(car))
    .sort((a, b) => {
      if (a.isFeatured !== b.isFeatured) return a.isFeatured ? -1 : 1;
      return numberOrZero(a.sortOrder) - numberOrZero(b.sortOrder);
    });
}

export async function fetchVehicleById(
  vehicleId,
  { tenantId = RENTOCAR_TENANT_ID } = {}
) {
  if (!vehicleId) return null;

  const reference = doc(db, "tenants", tenantId, "cars", vehicleId);
  const snapshot = await getDoc(reference);

  if (!snapshot.exists()) return null;

  const car = mapCarDocument(snapshot);
  return car.tenantId === tenantId && isRentableCar(car) ? car : null;
}

export const fetchCarById = fetchVehicleById;

function asDate(value) {
  if (!value) return null;
  if (value instanceof Date) return value;
  if (typeof value.toDate === "function") return value.toDate();

  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function toRentalDateTime(date, time) {
  if (!date || !time) return null;

  const parsed = new Date(`${date}T${time}:00`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function hasValidRentalPeriod(pickup, returned) {
  return (
    pickup instanceof Date &&
    returned instanceof Date &&
    !Number.isNaN(pickup.getTime()) &&
    !Number.isNaN(returned.getTime()) &&
    returned.getTime() > pickup.getTime()
  );
}

export function bookingOverlaps(booking, requestedPickup, requestedReturn) {
  const existingPickup = asDate(booking.pickupDateTime);
  const existingReturn = asDate(booking.returnDateTime);

  if (!existingPickup || !existingReturn) return false;

  return (
    existingPickup < requestedReturn &&
    existingReturn > requestedPickup
  );
}

function belongsToCar(booking, carId) {
  return String(booking.carId || "") === String(carId);
}

function isBlockingBooking(booking) {
  return AVAILABILITY_BLOCKING_STATUSES.includes(
    String(booking.status || "").trim()
  );
}

export async function checkVehicleAvailability({
  vehicleId,
  carId = vehicleId,
  requestedPickup,
  requestedReturn,
  tenantId = RENTOCAR_TENANT_ID,
}) {
  if (!hasValidRentalPeriod(requestedPickup, requestedReturn)) {
    throw new Error("Return time must be after pickup time.");
  }

  const vehicle = await fetchVehicleById(carId, { tenantId });
  if (!vehicle) throw new Error("This car is not available for booking.");

  const bookingsQuery = query(
    tenantCollection(tenantId, "bookings"),
    where("carId", "==", carId),
    where("status", "in", AVAILABILITY_BLOCKING_STATUSES)
  );

  const snapshot = await getDocsFromServer(bookingsQuery);

  const conflicts = snapshot.docs
    .map((bookingDoc) => ({
      id: bookingDoc.id,
      ...bookingDoc.data(),
    }))
    .filter(
      (booking) =>
        belongsToCar(booking, carId) &&
        isBlockingBooking(booking) &&
        bookingOverlaps(booking, requestedPickup, requestedReturn)
    );

  return {
    isAvailable: conflicts.length === 0,
    conflicts,
    vehicle,
  };
}

export async function fetchAvailableVehicles({
  requestedPickup,
  requestedReturn,
  tenantId = RENTOCAR_TENANT_ID,
}) {
  if (!hasValidRentalPeriod(requestedPickup, requestedReturn)) {
    throw new Error("Return time must be after pickup time.");
  }

  const cars = await fetchRentableVehicles({ tenantId });
  if (!cars.length) return [];

  const snapshot = await getDocsFromServer(
    query(
      tenantCollection(tenantId, "bookings"),
      where("status", "in", AVAILABILITY_BLOCKING_STATUSES),
      where("pickupDateTime", "<", Timestamp.fromDate(requestedReturn)),
      orderBy("pickupDateTime", "asc")
    )
  );

  const unavailableCarIds = new Set();

  snapshot.docs.forEach((bookingDoc) => {
    const booking = bookingDoc.data();

    if (
      isBlockingBooking(booking) &&
      bookingOverlaps(booking, requestedPickup, requestedReturn)
    ) {
      unavailableCarIds.add(String(booking.carId || ""));
    }
  });

  return cars.filter((car) => !unavailableCarIds.has(car.id));
}
  export async function createWebsiteBooking({
  currentUser,
  tenantId = RENTOCAR_TENANT_ID,

  carId,
  vehicleId,

  customerName,
  customerPhone,
  customerEmail = "",

  pickupDateTime,
  returnDateTime,

  pickupBranchId,
  returnBranchId = pickupBranchId,

  rentalType = "daily",
  pricingProfileId,

  baseAmount,
  extraKmAmount,
  extraTimeAmount,
  addOnsAmount,
  protectionAmount,
  discountAmount,
  taxAmount,
  securityDeposit,
  totalAmount,

  kmPackageId = "",
  kmPackageName = "",
  includedKm = 0,
  unlimitedKm = false,
  extraKmRate = 0,

  customerNote = "",
  pricing = null,

  termsAccepted = true,
}) {
  const selectedCarId = carId || vehicleId;
  const normalizedRentalType = String(rentalType || "").toLowerCase();

  if (!currentUser?.uid) {
    throw new Error("Please log in to complete your booking.");
  }

  if (!selectedCarId) throw new Error("Please select a car.");

  if (!hasValidRentalPeriod(pickupDateTime, returnDateTime)) {
    throw new Error("Return time must be after pickup time.");
  }

  if (!String(customerName || "").trim()) {
    throw new Error("Enter your full name.");
  }

  const normalizedPhone = String(customerPhone || "").replace(/\D/g, "");

  if (!/^[6-9]\d{9}$/.test(normalizedPhone)) {
    throw new Error("A valid 10-digit Indian mobile number is required.");
  }

  if (
    customerEmail &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(customerEmail).trim())
  ) {
    throw new Error("Enter a valid email address.");
  }

  if (!pickupBranchId) throw new Error("Please select a pickup branch.");

  if (!["hourly", "daily"].includes(normalizedRentalType)) {
    throw new Error("Rental type must be hourly or daily.");
  }

  if (!String(pricingProfileId || "").trim()) {
    throw new Error("Pricing profile is required.");
  }

  if (!termsAccepted) {
    throw new Error("Please accept the terms to continue.");
  }

  if (!pricing || pricing.source !== "website_pricing_engine") {
    throw new Error(
      "A calculated pricing breakdown is required. Please refresh the booking page and try again."
    );
  }

  if (String(pricing.pricingProfileId || "") !== String(pricingProfileId)) {
    throw new Error("The pricing profile does not match this vehicle.");
  }

  const amount = numberOrZero(baseAmount);
  const extraKm = numberOrZero(extraKmAmount ?? pricing.extraKmCharge);
  const extraTime = numberOrZero(extraTimeAmount ?? pricing.extraTimeCharge);
  const addOns = numberOrZero(addOnsAmount ?? pricing.addOnTotal);
  const protection = numberOrZero(protectionAmount ?? pricing.protectionTotal);
  const discount = numberOrZero(discountAmount ?? pricing.discountAmount);
  const tax = numberOrZero(taxAmount ?? pricing.taxAmount);
  const deposit = numberOrZero(securityDeposit ?? pricing.securityDeposit);
  const tripTotal = numberOrZero(totalAmount ?? pricing.total);
  const amountPayable = numberOrZero(
    pricing.amountPayable ?? tripTotal + deposit
  );

  const moneyValues = [
    amount,
    extraKm,
    extraTime,
    addOns,
    protection,
    discount,
    tax,
    deposit,
    tripTotal,
    amountPayable,
  ];

  if (moneyValues.some((value) => !Number.isFinite(value) || value < 0)) {
    throw new Error("Invalid booking pricing values.");
  }

  if (discount > amount + extraKm + extraTime + addOns + protection) {
    throw new Error("Discount cannot exceed the booking subtotal.");
  }

  if (tripTotal < 0 || amountPayable < tripTotal) {
    throw new Error("Invalid final booking amount.");
  }

  // Customer profile is required by the Flutter BookingService.
  const customerRef = doc(
    db,
    "tenants",
    tenantId,
    "customers",
    currentUser.uid
  );

  const customerSnapshot = await getDoc(customerRef);

  if (!customerSnapshot.exists()) {
    throw new Error(
      "Your customer profile was not found. Please complete your profile in the RentoCar app before booking."
    );
  }

  const customer = customerSnapshot.data() || {};

  if (
    customer.tenantId &&
    String(customer.tenantId) !== String(tenantId)
  ) {
    throw new Error("Your customer profile belongs to a different tenant.");
  }

  if (customer.isActive === false || customer.status === "inactive") {
    throw new Error(
      "Your customer account is inactive. Please contact RentoCar."
    );
  }

  const carRef = doc(db, "tenants", tenantId, "cars", selectedCarId);

  const pickupBranchRef = doc(
    db,
    "tenants",
    tenantId,
    "branches",
    pickupBranchId
  );

  const resolvedReturnBranchId = returnBranchId || pickupBranchId;

  const returnBranchRef = doc(
    db,
    "tenants",
    tenantId,
    "branches",
    resolvedReturnBranchId
  );

  const bookingRef = doc(tenantCollection(tenantId, "bookings"));
  const now = serverTimestamp();

  return runTransaction(db, async (transaction) => {
    const [
      carSnapshot,
      pickupBranchSnapshot,
      returnBranchSnapshot,
    ] = await Promise.all([
      transaction.get(carRef),
      transaction.get(pickupBranchRef),
      transaction.get(returnBranchRef),
    ]);

    if (!carSnapshot.exists()) throw new Error("Car not found.");

    if (!pickupBranchSnapshot.exists()) {
      throw new Error("The selected pickup branch no longer exists.");
    }

    if (!returnBranchSnapshot.exists()) {
      throw new Error("The selected return branch no longer exists.");
    }

    const car = mapCarDocument(carSnapshot);

    if (!isRentableCar(car)) {
      throw new Error("This car is currently not rentable.");
    }

    if (String(car.pricingProfileId || "") !== String(pricingProfileId)) {
      throw new Error(
        "The vehicle pricing profile has changed. Please refresh and calculate the price again."
      );
    }

    if (!car.branchIds.includes(pickupBranchId)) {
      throw new Error(
        "The selected pickup branch is not assigned to this car."
      );
    }

    if (!car.branchIds.includes(resolvedReturnBranchId)) {
      throw new Error(
        "The selected return branch is not assigned to this car."
      );
    }

    const pickupBranchData = pickupBranchSnapshot.data() || {};
    const returnBranchData = returnBranchSnapshot.data() || {};

    const pickupBranch = {
      id: pickupBranchSnapshot.id,
      ...pickupBranchData,
    };

    const returnBranch = {
      id: returnBranchSnapshot.id,
      ...returnBranchData,
    };

    // Best-effort availability check. Use a trusted Cloud Function
    // for race-free booking creation.
    const bookingsQuery = query(
      tenantCollection(tenantId, "bookings"),
      where("carId", "==", selectedCarId),
      where("status", "in", AVAILABILITY_BLOCKING_STATUSES)
    );

    const bookingSnapshot = await getDocsFromServer(bookingsQuery);

    const conflict = bookingSnapshot.docs.some((item) => {
      const booking = item.data();

      return (
        isBlockingBooking(booking) &&
        bookingOverlaps(booking, pickupDateTime, returnDateTime)
      );
    });

    if (conflict) {
      throw new Error(
        "This car has just been booked for the selected time. Please choose another time."
      );
    }

    const booking = {
      bookingId: bookingRef.id,
      tenantId,

      customerId: currentUser.uid,
      customerFirebaseUid: currentUser.uid,
      firebaseUid: currentUser.uid,

      carId: selectedCarId,
      branchId: pickupBranchId,

      status: "booking",
      paymentStatus: "unpaid",

      pickupDateTime: Timestamp.fromDate(pickupDateTime),
      returnDateTime: Timestamp.fromDate(returnDateTime),
      actualPickupDateTime: null,
      actualReturnDateTime: null,

      rentalType: normalizedRentalType,

      pricingVersion: numberOrZero(pricing.pricingVersion),
      specialPricingRuleId: pricing.specialPricingRuleId || null,

      pickupBranchId,
      returnBranchId: resolvedReturnBranchId,
      pickupBranch,
      returnBranch,

      car: {
        id: car.id,
        tenantId: car.tenantId,
        name: car.name,
        type: car.type,
        transmission: car.transmission,
        seats: car.seats,
        fuel: car.fuel,
        image: car.image,
        registrationNumber: car.registrationNumber || "",
      },

      kmPackageId: String(
        kmPackageId || pricing.selectedKmPackageId || ""
      ),
      kmPackageName: String(
        kmPackageName || pricing.selectedKmPackageName || ""
      ),
      includedKm: numberOrZero(includedKm ?? pricing.includedKm),
      unlimitedKm: Boolean(unlimitedKm ?? pricing.unlimitedKm),
      extraKmRate: numberOrZero(extraKmRate ?? pricing.extraKmRate),

      plannedKm: numberOrZero(pricing.plannedKm),
      actualKm: numberOrZero(pricing.actualKm),
      extraKm: numberOrZero(pricing.extraKm),

      pricingProfileId,

      baseAmount: amount,
      extraKmAmount: extraKm,
      extraTimeAmount: extraTime,
      addOnsAmount: addOns,
      protectionAmount: protection,
      discountAmount: discount,
      taxAmount: tax,

      securityDeposit: deposit,
      securityDepositType: String(
        pricing.securityDepositType || (deposit > 0 ? "cash" : "none")
      ),
      securityDepositDetails: pricing.securityDepositDetails || "",

      // Trip total excludes security deposit; amountPayable includes it.
      totalAmount: tripTotal,
      amountPayable,

      pricing: {
        ...pricing,
        source: "website_pricing_engine",
        pricingProfileId,
        calculatedAt: Timestamp.now(),
      },

      paidAmount: 0,
      refundAmount: 0,

      paymentId: null,
      paymentOrderId: null,
      paymentTransactionId: null,
      paymentMethod: null,

      couponCode: pricing.discountCode || null,

      customerName: String(customerName).trim(),
      customerPhone: normalizedPhone,
      customerEmail: String(customerEmail || "").trim(),

      customerNote: String(customerNote || ""),

      cancellationReason: "",
      rejectionReason: "",
      expiresAt: null,

      createdAt: now,
      updatedAt: now,

      createdBy: currentUser.uid,
      createdByRole: "customer",

      bookingSource: "customer",
      bookingChannel: "website",

      termsAccepted: Boolean(termsAccepted),
    };

    transaction.set(bookingRef, booking);

    transaction.update(carRef, {
      updatedAt: now,
    });

    return {
      id: bookingRef.id,
      ...booking,
      pickupDateTime,
      returnDateTime,
      baseAmount: amount,
      extraKmAmount: extraKm,
      extraTimeAmount: extraTime,
      addOnsAmount: addOns,
      protectionAmount: protection,
      discountAmount: discount,
      taxAmount: tax,
      securityDeposit: deposit,
      totalAmount: tripTotal,
      amountPayable,
    };
  });
}
  export async function fetchBranchById(
  branchId,
  { tenantId = RENTOCAR_TENANT_ID } = {}
) {
  if (!branchId) return null;

  const snapshot = await getDoc(
    doc(db, "tenants", tenantId, "branches", branchId)
  );

  return snapshot.exists()
    ? {
        id: snapshot.id,
        ...snapshot.data(),
      }
    : null;
}

export async function fetchBranchesForCar(
  carId,
  { tenantId = RENTOCAR_TENANT_ID } = {}
) {
  const car = await fetchVehicleById(carId, { tenantId });

  if (!car) return [];

  const branches = await Promise.all(
    car.branchIds.map((branchId) =>
      fetchBranchById(branchId, { tenantId })
    )
  );

  return branches.filter(Boolean);
}