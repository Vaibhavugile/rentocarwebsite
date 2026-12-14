import React, { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";

import {
  createWebsiteBooking,
  fetchVehicleById,
  fetchBranchesForCar,
  toRentalDateTime,
} from "../services/rentoCarBookingService";

import { useAuth } from "../context/AuthContext";
import { loadWebsitePricing, getPackagesForRentalType, calculateWebsitePrice } from "../services/rentoCarPricingService";
import SEO from "../components/SEO";
import "./Booking.css";

/* =====================================================
   HELPERS
===================================================== */

const formatPrice = (value) =>
  Number(value || 0).toLocaleString("en-IN", {
    maximumFractionDigits: 2,
  });

const normalizeDate = (value) => {
  if (!value) return "";

  if (typeof value === "string") {
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return value;
    }

    const parsed = new Date(value);

    if (Number.isNaN(parsed.getTime())) return "";

    return [
      parsed.getFullYear(),
      String(parsed.getMonth() + 1).padStart(2, "0"),
      String(parsed.getDate()).padStart(2, "0"),
    ].join("-");
  }

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return [
      value.getFullYear(),
      String(value.getMonth() + 1).padStart(2, "0"),
      String(value.getDate()).padStart(2, "0"),
    ].join("-");
  }

  return "";
};

const getToday = () => normalizeDate(new Date());

const formatDisplayDate = (dateStr) => {
  if (!dateStr) return "Not selected";

  const date = new Date(`${dateStr}T00:00:00`);

  if (Number.isNaN(date.getTime())) return "Not selected";

  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

const getBranchName = (branch) =>
  branch?.name ||
  branch?.branchName ||
  branch?.title ||
  branch?.location ||
  branch?.address ||
  branch?.id ||
  "Branch";

/* =====================================================
   BOOKING PAGE
===================================================== */

export default function Booking() {
  const { id } = useParams();

  const navigate = useNavigate();

  const location = useLocation();

  const { currentUser } = useAuth();

  const state = location.state || {};

  const bookingParams = useMemo(
    () => new URLSearchParams(location.search),
    [location.search]
  );

  /* =====================================================
     CAR STATE
  ===================================================== */

  const [loadedCar, setLoadedCar] = useState(state.car || null);

  const car = state.car || loadedCar;

  const [carLoading, setCarLoading] = useState(!state.car);

  const [carError, setCarError] = useState("");

  /* =====================================================
     DATE AND TIME
  ===================================================== */

  const pickupDate = normalizeDate(
    state.pickupDate ||
      state.pickUpDate ||
      state.startDate ||
      state.fromDate ||
      state.checkIn ||
      state.checkInDate ||
      bookingParams.get("pickupDate")
  );

  const dropDate = normalizeDate(
    state.dropDate ||
      state.dropOffDate ||
      state.endDate ||
      state.toDate ||
      state.checkOut ||
      state.checkOutDate ||
      bookingParams.get("returnDate")
  );

  const pickupTime =
    state.pickupTime ||
    state.pickUpTime ||
    state.startTime ||
    state.fromTime ||
    bookingParams.get("pickupTime") ||
    "10:00";

  const dropTime =
    state.dropTime ||
    state.dropOffTime ||
    state.endTime ||
    state.toTime ||
    bookingParams.get("returnTime") ||
    "18:00";

  const pickupDateTime = useMemo(
    () => toRentalDateTime(pickupDate, pickupTime),
    [pickupDate, pickupTime]
  );

  const returnDateTime = useMemo(
    () => toRentalDateTime(dropDate, dropTime),
    [dropDate, dropTime]
  );

  const today = useMemo(() => getToday(), []);

  /* =====================================================
     CUSTOMER DETAILS
  ===================================================== */

  const getLoggedInPhone = () => {
    const firebasePhone = currentUser?.phoneNumber || "";

    if (firebasePhone.startsWith("+91")) {
      return firebasePhone.slice(3);
    }

    return firebasePhone.replace(/\D/g, "").slice(-10);
  };

  const [name, setName] = useState(
    currentUser?.displayName || ""
  );

  const [phone] = useState(getLoggedInPhone());

  const [email, setEmail] = useState(
    currentUser?.email || ""
  );

  useEffect(() => {
    if (currentUser?.displayName) {
      setName(currentUser.displayName);
    }

    if (currentUser?.email) {
      setEmail(currentUser.email);
    }
  }, [currentUser]);

  /* =====================================================
     BRANCHES
  ===================================================== */

  const [branches, setBranches] = useState([]);

  const [branchesLoading, setBranchesLoading] = useState(false);

  const [branchError, setBranchError] = useState("");

  const [pickupBranchId, setPickupBranchId] = useState(
    state.pickupBranchId || ""
  );

  const [returnBranchId, setReturnBranchId] = useState(
    state.returnBranchId || ""
  );

  useEffect(() => {
    let active = true;

    const loadBranches = async () => {
      if (!car?.id) return;

      try {
        setBranchesLoading(true);
        setBranchError("");

        const result = await fetchBranchesForCar(car.id);

        if (!active) return;

        setBranches(result);

        if (result.length === 1) {
          setPickupBranchId((current) => current || result[0].id);
          setReturnBranchId((current) => current || result[0].id);
        }
      } catch (error) {
        console.error("Unable to load car branches:", error);

        if (active) {
          setBranches([]);
          setBranchError(
            error?.message || "Unable to load pickup branches."
          );
        }
      } finally {
        if (active) {
          setBranchesLoading(false);
        }
      }
    };

    loadBranches();

    return () => {
      active = false;
    };
  }, [car?.id]);

  /* =====================================================
     LOAD CAR WHEN PAGE IS OPENED DIRECTLY
  ===================================================== */

  useEffect(() => {
    let active = true;

    const loadCar = async () => {
      if (state.car || !id) {
        setCarLoading(false);
        return;
      }

      try {
        setCarLoading(true);
        setCarError("");

        const vehicle = await fetchVehicleById(id);

        if (!active) return;

        if (!vehicle) {
          setLoadedCar(null);
          setCarError("This car is no longer available.");
          return;
        }

        setLoadedCar(vehicle);
      } catch (error) {
        console.error("Unable to reload booking vehicle:", error);

        if (active) {
          setCarError(
            error?.message || "Unable to load vehicle details."
          );
        }
      } finally {
        if (active) {
          setCarLoading(false);
        }
      }
    };

    loadCar();

    return () => {
      active = false;
    };
  }, [id, state.car]);

  /* =====================================================
     BOOKING STATE
  ===================================================== */

  const [agreed, setAgreed] = useState(false);

  const [errors, setErrors] = useState({});

  const [submitting, setSubmitting] = useState(false);

  const [submitError, setSubmitError] = useState("");

  const [success, setSuccess] = useState(false);

  const [bookingId, setBookingId] = useState("");

  /* =====================================================
     CAR DATA
  ===================================================== */

  const carName = car?.name || "Vehicle";

  const carImage =
    car?.image ||
    (Array.isArray(car?.images) ? car.images[0] : "") ||
    "/logo.png";

  const carType = car?.type || "Car";

  const transmission = car?.transmission || "Manual";

  const fuel = car?.fuel || "Petrol";

  const seats = Number(car?.seats) || 5;

  const pricingProfileId = car?.pricingProfileId || "";
  const [pricingData, setPricingData] = useState(null);
  const [pricingLoading, setPricingLoading] = useState(false);
  const [pricingError, setPricingError] = useState("");
  const [rentalType, setRentalType] = useState("daily");
  const [selectedKmPackageId, setSelectedKmPackageId] = useState("");
  const [plannedKm, setPlannedKm] = useState(0);
  const [selectedProtectionId, setSelectedProtectionId] = useState("");
  const [selectedDiscountId, setSelectedDiscountId] = useState("");

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      setPricingData(null);
      setSelectedKmPackageId("");
      if (!pricingProfileId) return;
      setPricingLoading(true);
      setPricingError("");
      try {
        const result = await loadWebsitePricing({
          tenantId: car?.tenantId || "tenant_001",
          pricingProfileId,
        });
        if (!mounted) return;
        const daily = getPackagesForRentalType(result.profile, "daily");
        const hourly = getPackagesForRentalType(result.profile, "hourly");
        if (!daily.length && !hourly.length) throw new Error("No active rental packages are configured.");
        const defaultType = daily.length ? "daily" : "hourly";
        setPricingData(result);
        setRentalType(defaultType);
        setSelectedKmPackageId((daily.length ? daily : hourly)[0].id);
      } catch (error) {
        if (mounted) setPricingError(error.message || "Unable to load pricing.");
      } finally {
        if (mounted) setPricingLoading(false);
      }
    };
    load();
    return () => { mounted = false; };
  }, [car?.tenantId, pricingProfileId]);

  const availableRentalTypes = ["hourly", "daily"].filter((type) =>
    getPackagesForRentalType(pricingData?.profile, type).length > 0
  );
  const availableKmPackages = getPackagesForRentalType(pricingData?.profile, rentalType);

  const { pricingResult, calculatedPricingError } = useMemo(() => {
    if (!pricingData || !selectedKmPackageId || !pickupDateTime || !returnDateTime) {
      return { pricingResult: null, calculatedPricingError: "" };
    }
    try {
      return {
        pricingResult: calculateWebsitePrice({
          pricing: pricingData,
          pickupDateTime,
          returnDateTime,
          rentalType,
          selectedKmPackageId,
          plannedKm,
          selectedProtectionId,
          selectedDiscountId,
        }),
        calculatedPricingError: "",
      };
    } catch (error) {
      return { pricingResult: null, calculatedPricingError: error.message };
    }
  }, [pricingData, pickupDateTime, returnDateTime, rentalType, selectedKmPackageId,
    plannedKm, selectedProtectionId, selectedDiscountId]);

  const tripDays = pricingResult?.rentalDays || 0;
  const rentalPrice = pricingResult?.rentalPrice || 0;
  const deposit = pricingResult?.securityDeposit || 0;
  const bookingTotal = pricingResult?.amountPayable || 0;
  const kmLabel = pricingResult?.selectedKmPackageName || "Not selected";
  const durationLabel = rentalType === "hourly"
    ? `${Math.ceil(pricingResult?.durationHours || 0)} hour(s)`
    : `${tripDays} day(s)`;

  /* =====================================================
     SEO
  ===================================================== */

  const bookingSeoTitle = car
    ? `Book ${carName} | RentoCar`
    : "Confirm Your Booking | RentoCar";

  const bookingSeoDescription = car
    ? `Confirm your ${carName} self-drive car rental booking with RentoCar. Review your trip details and booking information.`
    : "Review and confirm your self-drive car rental booking with RentoCar.";

  /* =====================================================
     VALIDATION
  ===================================================== */

  const validate = () => {
    const nextErrors = {};

    if (!currentUser) {
      nextErrors.auth = "Please log in to complete your booking.";
    }

    if (!name.trim()) {
      nextErrors.name = "Please enter your full name.";
    }

    if (!/^[6-9]\d{9}$/.test(phone.trim())) {
      nextErrors.phone =
        "Your login phone number is unavailable. Please log in using your mobile number.";
    }

    if (
      email.trim() &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
    ) {
      nextErrors.email = "Enter a valid email address.";
    }

    if (!pickupDate || !dropDate) {
      nextErrors.dateTime =
        "Please select pickup and return dates.";
    } else if (pickupDate < today) {
      nextErrors.dateTime =
        "Pickup date cannot be in the past.";
    } else if (
      !pickupDateTime ||
      !returnDateTime ||
      returnDateTime <= pickupDateTime
    ) {
      nextErrors.dateTime =
        "Return date and time must be after pickup date and time.";
    }

    if (!car?.id) {
      nextErrors.car = "Vehicle information is unavailable.";
    }

    if (!pricingProfileId || !pricingResult || pricingError || pricingLoading) {
      nextErrors.pricing = pricingError || calculatedPricingError ||
        "Please select a valid rental package and dates.";
    }

    if (!branches.length) {
      nextErrors.branch =
        "No pickup branch is assigned to this car.";
    } else if (!pickupBranchId) {
      nextErrors.pickupBranch =
        "Please select a pickup branch.";
    }

    if (!agreed) {
      nextErrors.agreed =
        "Please accept the terms to continue.";
    }

    setErrors(nextErrors);

    return nextErrors;
  };

  /* =====================================================
     CONFIRM BOOKING
  ===================================================== */

  const handleConfirmBooking = async (event) => {
    event?.preventDefault();

    if (!car || submitting) return;

    const validationErrors = validate();

    if (Object.keys(validationErrors).length > 0) {
      const formElement = document.querySelector(
        ".booking-form-card"
      );

      formElement?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });

      return;
    }

    setSubmitting(true);
    setSubmitError("");

    try {
      const createdBooking = await createWebsiteBooking({
        currentUser,

        tenantId: car.tenantId || "tenant_001",

        carId: car.id,

        customerName: name.trim(),
        customerPhone: phone.trim(),
        customerEmail: email.trim(),

        pickupDateTime,
        returnDateTime,

        pickupBranchId,
        returnBranchId: returnBranchId || pickupBranchId,

        rentalType,
        pricingProfileId,
        baseAmount: pricingResult.rentalPrice,
        securityDeposit: pricingResult.securityDeposit,
        totalAmount: pricingResult.total,
        kmPackageId: pricingResult.selectedKmPackageId,
        kmPackageName: pricingResult.selectedKmPackageName,
        includedKm: pricingResult.includedKm,
        unlimitedKm: pricingResult.unlimitedKm,
        extraKmRate: pricingResult.extraKmRate,
        customerNote: "",
        pricing: {
          ...pricingResult,
          source: "website_pricing_engine",
          pickupDateTime: pickupDateTime.toISOString(),
          returnDateTime: returnDateTime.toISOString(),
        },
        termsAccepted: agreed,
      });

      setBookingId(createdBooking.id);
      setSuccess(true);
    } catch (error) {
      console.error("RentoCar booking creation failed:", error);

      setSubmitError(
        error?.message ||
          "Couldn't create your booking. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  /* =====================================================
     LOADING
  ===================================================== */

  if (carLoading) {
    return (
      <>
        <SEO
          title="Loading Booking | RentoCar"
          description="Loading your RentoCar booking details."
          canonical="/booking"
          noIndex
        />

        <div className="booking-empty">
          <div className="booking-empty-card">
            <div className="booking-empty-icon">🚗</div>
            <h2>Loading your trip details...</h2>
            <p>Please wait a moment.</p>
          </div>
        </div>
      </>
    );
  }

  /* =====================================================
     NO CAR
  ===================================================== */

  if (!car) {
    return (
      <>
        <SEO
          title="Booking Details Not Found | RentoCar"
          description="The requested RentoCar booking details could not be found."
          canonical="/booking"
          noIndex
        />

        <div className="booking-empty">
          <div className="booking-empty-card">
            <div className="booking-empty-icon">🚗</div>

            <h2>We couldn't find your trip details</h2>

            <p>
              {carError ||
                "Please go back and select a car to book again."}
            </p>

            <button
              type="button"
              className="booking-primary-btn"
              onClick={() => navigate("/cars")}
            >
              ← Browse Cars
            </button>
          </div>
        </div>
      </>
    );
  }

  /* =====================================================
     SUCCESS SCREEN
  ===================================================== */

  if (success) {
    return (
      <>
        <SEO
          title={`Booking Received - ${carName} | RentoCar`}
          description={`Your ${carName} booking request has been received by RentoCar.`}
          canonical="/booking"
          noIndex
        />

        <div className="booking-success-page">
          <div className="booking-success-card">

            <div className="success-check">✓</div>

            <div className="success-badge">
              BOOKING REQUEST RECEIVED
            </div>

            <h1>Your booking request is received!</h1>

            <p className="success-description">
              Your {carName} booking request has been submitted.
              Our team will verify the booking and payment status.
            </p>

            <div className="success-id">
              <span>Booking ID</span>
              <strong>{bookingId}</strong>
            </div>

            <div className="success-car">
              <img
                src={carImage}
                alt={carName}
                onError={(event) => {
                  event.currentTarget.onerror = null;
                  event.currentTarget.src = "/logo.png";
                }}
              />

              <div>
                <h3>{carName}</h3>

                <p>
                  {transmission} · {fuel} · {seats} seats
                </p>
              </div>
            </div>

            <div className="success-summary">

              <div className="success-row">
                <span>Pickup</span>
                <strong>
                  {formatDisplayDate(pickupDate)} · {pickupTime}
                </strong>
              </div>

              <div className="success-row">
                <span>Drop</span>
                <strong>
                  {formatDisplayDate(dropDate)} · {dropTime}
                </strong>
              </div>

              <div className="success-row">
                <span>Duration</span>
                <strong>
                  {durationLabel}
                </strong>
              </div>

              <div className="success-row">
                <span>Phone</span>
                <strong>+91 {phone}</strong>
              </div>

              <div className="success-row total">
                <span>Amount payable</span>
                <strong>₹{formatPrice(bookingTotal)}</strong>
              </div>

              <p>
                Pricing is calculated from the assigned rental profile.
                Final availability and charges remain subject to confirmation.
              </p>

            </div>

            <div className="success-actions">

              <button
                type="button"
                className="booking-primary-btn"
                onClick={() => navigate("/my-bookings")}
              >
                View My Bookings
              </button>

              <button
                type="button"
                className="booking-secondary-btn"
                onClick={() => navigate("/cars")}
              >
                Browse More Cars
              </button>

            </div>
          </div>
        </div>
      </>
    );
  }

  /* =====================================================
     MAIN BOOKING PAGE
  ===================================================== */

  return (
    <>
      <SEO
        title={bookingSeoTitle}
        description={bookingSeoDescription}
        canonical="/booking"
        noIndex
      />

      <div className="booking-page">

        {/* TOP HEADER */}

        <div className="booking-topbar">

          <button
            type="button"
            className="booking-back-btn"
            onClick={() => navigate(-1)}
          >
            ←
          </button>

          <div>
            <h1>Confirm your trip</h1>
            <p>Review your booking before continuing</p>
          </div>

        </div>

        {/* PROGRESS */}

        <div className="booking-progress">

          <div className="progress-step active">
            <span>1</span>
            <p>Trip details</p>
          </div>

          <div className="progress-line active" />

          <div className="progress-step active">
            <span>2</span>
            <p>Confirm</p>
          </div>

          <div className="progress-line" />

          <div className="progress-step">
            <span>3</span>
            <p>Done</p>
          </div>

        </div>

        <div className="booking-layout">

          {/* LEFT FORM */}

          <form
            className="booking-form-card"
            onSubmit={handleConfirmBooking}
          >

            {/* LOGIN */}

            {!currentUser && (
              <div className="booking-login-banner">
                <div>
                  <strong>Login required</strong>
                  <span>
                    Please log in to complete your booking.
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    navigate("/login", {
                      state: {
                        redirectTo: location.pathname + location.search,
                        bookingState: state,
                      },
                    })
                  }
                >
                  Log in
                </button>
              </div>
            )}

            {/* TRIP DETAILS */}

            <section className="booking-section">

              <div className="section-heading">

                <div className="section-number">1</div>

                <div>
                  <h2>Your trip</h2>
                  <p>Selected pickup and drop details</p>
                </div>

              </div>

              <div className="trip-details-box">

                <div className="trip-detail">

                  <div className="trip-icon">📅</div>

                  <div>
                    <span>PICKUP</span>

                    <strong>
                      {formatDisplayDate(pickupDate)}
                    </strong>

                    <small>{pickupTime}</small>
                  </div>

                </div>

                <div className="trip-divider" />

                <div className="trip-detail">

                  <div className="trip-icon">📅</div>

                  <div>
                    <span>DROP</span>

                    <strong>
                      {formatDisplayDate(dropDate)}
                    </strong>

                    <small>{dropTime}</small>
                  </div>

                </div>

              </div>

              <div className="trip-duration">
                {durationLabel} trip
              </div>

              {errors.dateTime && (
                <span className="field-error">
                  {errors.dateTime}
                </span>
              )}

            </section>

            {/* BRANCH SELECTION */}

            <section className="booking-section">

              <div className="section-heading">

                <div className="section-number">2</div>

                <div>
                  <h2>Pickup and return location</h2>
                  <p>Select an assigned branch for this car</p>
                </div>

              </div>

              {branchesLoading ? (
                <p>Loading available branches...</p>
              ) : branchError ? (
                <p className="booking-submit-error">
                  {branchError}
                </p>
              ) : branches.length === 0 ? (
                <p className="booking-submit-error">
                  No branches are assigned to this car.
                  Please contact RentoCar.
                </p>
              ) : (
                <>
                  <div className="booking-field">

                    <label htmlFor="pickup-branch">
                      Pickup branch
                    </label>

                    <select
                      id="pickup-branch"
                      value={pickupBranchId}
                      onChange={(event) => {
                        setPickupBranchId(event.target.value);

                        if (!returnBranchId) {
                          setReturnBranchId(event.target.value);
                        }
                      }}
                    >
                      <option value="">
                        Select pickup branch
                      </option>

                      {branches.map((branch) => (
                        <option
                          key={branch.id}
                          value={branch.id}
                        >
                          {getBranchName(branch)}
                        </option>
                      ))}
                    </select>

                    {errors.pickupBranch && (
                      <span className="field-error">
                        {errors.pickupBranch}
                      </span>
                    )}

                  </div>

                  <div className="booking-field">

                    <label htmlFor="return-branch">
                      Return branch
                    </label>

                    <select
                      id="return-branch"
                      value={returnBranchId || pickupBranchId}
                      onChange={(event) =>
                        setReturnBranchId(event.target.value)
                      }
                    >
                      <option value="">
                        Select return branch
                      </option>

                      {branches.map((branch) => (
                        <option
                          key={branch.id}
                          value={branch.id}
                        >
                          {getBranchName(branch)}
                        </option>
                      ))}
                    </select>

                  </div>
                </>
              )}

              {errors.branch && (
                <span className="field-error">
                  {errors.branch}
                </span>
              )}

            </section>

            {/* PRICING OPTIONS */}
            <section className="booking-section">
              <div className="section-heading">
                <div className="section-number">3</div>
                <div>
                  <h2>Rental package</h2>
                  <p>Pricing is loaded from the vehicle's assigned profile</p>
                </div>
              </div>
              {pricingLoading && <p>Loading rental packages...</p>}
              {(pricingError || calculatedPricingError) && (
                <p className="booking-submit-error">{pricingError || calculatedPricingError}</p>
              )}
              {pricingData && (
                <>
                  <div className="booking-field">
                    <label htmlFor="rental-type">Rental type</label>
                    <select id="rental-type" value={rentalType} onChange={(event) => {
                      const next = event.target.value;
                      setRentalType(next);
                      setSelectedKmPackageId(getPackagesForRentalType(pricingData.profile, next)[0]?.id || "");
                    }}>
                      {availableRentalTypes.map((type) => (
                        <option key={type} value={type}>{type === "hourly" ? "Hourly" : "Daily"}</option>
                      ))}
                    </select>
                  </div>
                  <div className="booking-field">
                    <label htmlFor="km-package">Kilometre package</label>
                    <select id="km-package" value={selectedKmPackageId} onChange={(event) => setSelectedKmPackageId(event.target.value)}>
                      {availableKmPackages.map((pkg) => (
                        <option key={pkg.id} value={pkg.id}>
                          {pkg.name} — {pkg.unlimitedKm ? "Unlimited KM" : `${formatPrice(pkg.includedKm)} KM${rentalType === "daily" ? " / day" : ""}`}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="booking-field">
                    <label htmlFor="planned-km">Planned kilometres (optional)</label>
                    <input id="planned-km" type="number" min="0" value={plannedKm}
                      onChange={(event) => setPlannedKm(Math.max(0, Number(event.target.value) || 0))} />
                  </div>
                  {pricingData.protectionPlans.length > 0 && (
                    <div className="booking-field">
                      <label htmlFor="protection-plan">Protection plan</label>
                      <select id="protection-plan" value={selectedProtectionId} onChange={(event) => setSelectedProtectionId(event.target.value)}>
                        <option value="">No additional protection</option>
                        {pricingData.protectionPlans.map((plan) => <option key={plan.id} value={plan.id}>
                          {plan.name || plan.title} — ₹{formatPrice(plan.price)}{plan.isPerDay ? " / day" : ""}
                        </option>)}
                      </select>
                    </div>
                  )}
                  {pricingData.discounts.length > 0 && (
                    <div className="booking-field">
                      <label htmlFor="discount-rule">Discount</label>
                      <select id="discount-rule" value={selectedDiscountId} onChange={(event) => setSelectedDiscountId(event.target.value)}>
                        <option value="">No discount</option>
                        {pricingData.discounts.map((discount) => <option key={discount.id} value={discount.id}>
                          {discount.name || discount.code || discount.id}
                        </option>)}
                      </select>
                    </div>
                  )}
                </>
              )}
            </section>

            {/* GUEST DETAILS */}

            <section className="booking-section">

              <div className="section-heading">

                <div className="section-number">4</div>

                <div>
                  <h2>Guest details</h2>
                  <p>
                    Enter your details exactly as on your
                    driving licence
                  </p>
                </div>

              </div>

              <div className="booking-field">

                <label htmlFor="booking-name">
                  Full name
                </label>

                <input
                  id="booking-name"
                  type="text"
                  placeholder="Enter your full name"
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value);
                    setErrors((current) => ({
                      ...current,
                      name: "",
                    }));
                  }}
                />

                {errors.name && (
                  <span className="field-error">
                    {errors.name}
                  </span>
                )}

              </div>

              <div className="booking-field-row">

                <div className="booking-field">

                  <label>Mobile number</label>

                  <div className="phone-input-wrapper">

                    <span className="phone-country">+91</span>

                    <input
                      type="tel"
                      value={phone}
                      readOnly
                      disabled
                      className="fixed-phone-input"
                      placeholder="Login phone number"
                    />

                    <span className="phone-verified">✓</span>

                  </div>

                  <small className="phone-fixed-note">
                    This number is linked to your login account.
                  </small>

                  {errors.phone && (
                    <span className="field-error">
                      {errors.phone}
                    </span>
                  )}

                </div>

                <div className="booking-field">

                  <label htmlFor="booking-email">
                    Email address
                  </label>

                  <input
                    id="booking-email"
                    type="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(event) => {
                      setEmail(event.target.value);
                      setErrors((current) => ({
                        ...current,
                        email: "",
                      }));
                    }}
                  />

                  {errors.email && (
                    <span className="field-error">
                      {errors.email}
                    </span>
                  )}

                </div>

              </div>

            </section>

            {/* PRICING PROFILE NOTICE */}

            {!pricingProfileId && (
              <p className="booking-submit-error">
                This vehicle has no pricing profile configured.
                Booking cannot continue until its pricing profile
                is configured in the admin app.
              </p>
            )}

            {/* TERMS */}

            <section className="booking-section terms-section">

              <label className="booking-terms">

                <input
                  type="checkbox"
                  checked={agreed}
                  onChange={(event) =>
                    setAgreed(event.target.checked)
                  }
                />

                <span>
                  I agree to RentoCar's Terms of Service,
                  Cancellation Policy and Rental Agreement.
                </span>

              </label>

              {errors.agreed && (
                <span className="field-error">
                  {errors.agreed}
                </span>
              )}

              {errors.auth && (
                <p className="booking-submit-error">
                  {errors.auth}
                </p>
              )}

              {errors.pricing && (
                <p className="booking-submit-error">
                  {errors.pricing}
                </p>
              )}

              {submitError && (
                <p className="booking-submit-error">
                  {submitError}
                </p>
              )}

              {Object.values(errors).filter(Boolean).length > 0 && (
                <div className="booking-submit-error">
                  <strong>
                    Please fix the following before continuing:
                  </strong>

                  <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
                    {Object.values(errors).filter(Boolean).map((message, index) => (
                      <li key={index}>{message}</li>
                    ))}
                  </ul>
                </div>
              )}

            </section>

            {/* DESKTOP BUTTON */}

            <button
              type="submit"
              className="booking-primary-btn full-width confirm-btn"
              disabled={
                submitting ||
                branchesLoading ||
                !pricingProfileId ||
                !pricingResult ||
                pricingLoading
              }
            >
              {submitting
                ? "Creating booking..."
                : `Confirm Booking — ₹${formatPrice(bookingTotal)}`}
            </button>

            <div className="booking-secure-note">
              🔒 Your information is secure. Payment is not
              collected by this booking request.
            </div>

          </form>

          {/* RIGHT SUMMARY */}

          <aside className="booking-summary-card">

            <div className="summary-header">

              <h2>Booking summary</h2>

              <span>
                {durationLabel}
              </span>

            </div>

            {/* CAR */}

            <div className="summary-car">

              <img
                src={carImage}
                alt={carName}
                onError={(event) => {
                  event.currentTarget.onerror = null;
                  event.currentTarget.src = "/logo.png";
                }}
              />

              <div>
                <h3>{carName}</h3>

                <p>
                  {transmission} · {fuel} · {seats} seats
                </p>

                {car.rating && (
                  <span className="summary-rating">
                    ★ {car.rating}
                  </span>
                )}
              </div>

            </div>

            {/* TRIP */}

            <div className="summary-trip">

              <div className="summary-trip-row">

                <div>
                  <span>Pickup</span>
                  <small>{formatDisplayDate(pickupDate)}</small>
                </div>

                <strong>{pickupTime}</strong>

              </div>

              <div className="summary-trip-row">

                <div>
                  <span>Drop</span>
                  <small>{formatDisplayDate(dropDate)}</small>
                </div>

                <strong>{dropTime}</strong>

              </div>

              <div className="summary-trip-row">

                <div>
                  <span>Pickup branch</span>
                </div>

                <strong>
                  {getBranchName(
                    branches.find(
                      (branch) => branch.id === pickupBranchId
                    )
                  )}
                </strong>

              </div>

              <div className="summary-trip-row">

                <div>
                  <span>Return branch</span>
                </div>

                <strong>
                  {getBranchName(
                    branches.find(
                      (branch) =>
                        branch.id ===
                        (returnBranchId || pickupBranchId)
                    )
                  )}
                </strong>

              </div>

              <div className="summary-trip-row">

                <div>
                  <span>Rental basis</span>
                </div>

                <strong>{kmLabel}</strong>

              </div>

              <div className="summary-trip-row">

                <div>
                  <span>Phone</span>
                </div>

                <strong>+91 {phone}</strong>

              </div>

            </div>

            {/* PRICE */}

            <div className="summary-price">
              <div className="summary-price-row"><span>Rental ({durationLabel})</span><span>₹{formatPrice(rentalPrice)}</span></div>
              <div className="summary-price-row"><span>KM package</span><span>{kmLabel}</span></div>
              <div className="summary-price-row"><span>Included KM</span><span>{pricingResult?.unlimitedKm ? "Unlimited" : formatPrice(pricingResult?.includedKm)}</span></div>
              <div className="summary-price-row"><span>Extra KM</span><span>₹{formatPrice(pricingResult?.extraKmCharge)}</span></div>
              <div className="summary-price-row"><span>Extra time</span><span>₹{formatPrice(pricingResult?.extraTimeCharge)}</span></div>
              <div className="summary-price-row"><span>Add-ons</span><span>₹{formatPrice(pricingResult?.addOnTotal)}</span></div>
              <div className="summary-price-row"><span>Protection</span><span>₹{formatPrice(pricingResult?.protectionTotal)}</span></div>
              <div className="summary-price-row"><span>Discount</span><span>-₹{formatPrice(pricingResult?.discountAmount)}</span></div>
              <div className="summary-price-row"><span>Tax</span><span>₹{formatPrice(pricingResult?.taxAmount)}</span></div>
              <div className="summary-price-row"><span>Trip total</span><span>₹{formatPrice(pricingResult?.total)}</span></div>
              <div className="summary-price-row muted"><span>Security deposit ({pricingResult?.securityDepositType || "none"})</span><span>₹{formatPrice(deposit)}</span></div>
              <div className="price-separator" />
              <div className="summary-price-row total">
                <div><span>Amount payable</span><small>Trip total + monetary security deposit</small></div>
                <strong>₹{formatPrice(bookingTotal)}</strong>
              </div>
              <small className="price-description">Calculated using the assigned Flutter pricing profile. Booking is subject to confirmation.</small>
            </div>

            <div className="summary-trust">
              <div>✓</div>
              <span>
                Booking request subject to availability
                and confirmation.
              </span>
            </div>

          </aside>

        </div>

        {/* MOBILE STICKY BAR */}

        <div className="booking-sticky-bar">

          <div>
            <span>Amount payable</span>
            <strong>₹{formatPrice(bookingTotal)}</strong>
          </div>

          <button
            type="button"
            className="booking-primary-btn"
            disabled={
              submitting ||
              branchesLoading ||
              !pricingProfileId
            }
            onClick={handleConfirmBooking}
          >
            {submitting ? "Creating..." : "Confirm Booking"}
          </button>

        </div>

      </div>
    </>
  );
}