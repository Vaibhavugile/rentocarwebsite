
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";

import {
  fetchVehicleById,
  checkVehicleAvailability,
  toRentalDateTime,
} from "../services/rentoCarBookingService";

import {
  loadWebsitePricing,
  getPackagesForRentalType,
} from "../services/rentoCarPricingService";

import SEO from "../components/SEO";
import "./CarDetails.css";

/* =====================================================
   HELPERS
===================================================== */

const TENANT_ID = "tenant_001";

const formatPrice = (value) =>
  Number(value || 0).toLocaleString("en-IN", {
    maximumFractionDigits: 0,
  });

const getToday = () => {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
};

const normalizeText = (value, fallback = "") =>
  String(value || fallback).trim();

const uniqueImages = (images) =>
  [...new Set(
    images
      .filter((image) => typeof image === "string")
      .map((image) => image.trim())
      .filter(Boolean)
  )];

const getPackageId = (item) =>
  String(item?.id || item?.packageId || "").trim();

const getPackageName = (item) =>
  String(item?.name || item?.title || "Rental package").trim();

const getPackageRate = (item, rentalType) => {
  const value =
    rentalType === "hourly"
      ? item?.hourlyRate
      : item?.dailyRate;

  const rate = Number(value);

  return Number.isFinite(rate) && rate >= 0 ? rate : null;
};

const getPackageDescription = (item) => {
  const includedKm = Number(item?.includedKm);
  const unlimitedKm = item?.unlimitedKm === true;

  if (unlimitedKm) return "Unlimited kilometres";

  if (Number.isFinite(includedKm) && includedKm > 0) {
    return `${includedKm.toLocaleString("en-IN")} km included`;
  }

  return "Package pricing";
};

/* =====================================================
   CAR DETAILS
===================================================== */

export default function CarDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();

  const searchParams = useMemo(
    () => new URLSearchParams(location.search),
    [location.search]
  );

  /* =====================================================
     STATE
  ===================================================== */

  const [car, setCar] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [pricing, setPricing] = useState(null);
  const [pricingLoading, setPricingLoading] = useState(false);
  const [pricingError, setPricingError] = useState("");

  const [activeImage, setActiveImage] = useState(0);

  const [pickupDate, setPickupDate] = useState(
    searchParams.get("pickupDate") || ""
  );

  const [dropDate, setDropDate] = useState(
    searchParams.get("returnDate") || ""
  );

  const [pickupTime, setPickupTime] = useState(
    searchParams.get("pickupTime") || "10:00"
  );

  const [dropTime, setDropTime] = useState(
    searchParams.get("returnTime") || "18:00"
  );

  const [rentalType, setRentalType] = useState(
    searchParams.get("rentalType") === "hourly" ? "hourly" : "daily"
  );

  const [selectedPackageId, setSelectedPackageId] = useState(
    searchParams.get("kmPackageId") || ""
  );

  const [bookingDateError, setBookingDateError] = useState("");
  const [checkingAvailability, setCheckingAvailability] = useState(false);

  const today = useMemo(() => getToday(), []);

  /* =====================================================
     SYNC URL PARAMETERS
  ===================================================== */

  useEffect(() => {
    setPickupDate(searchParams.get("pickupDate") || "");
    setDropDate(searchParams.get("returnDate") || "");
    setPickupTime(searchParams.get("pickupTime") || "10:00");
    setDropTime(searchParams.get("returnTime") || "18:00");

    const urlRentalType = searchParams.get("rentalType");
    setRentalType(urlRentalType === "hourly" ? "hourly" : "daily");

    setSelectedPackageId(searchParams.get("kmPackageId") || "");
  }, [location.search, searchParams]);

  /* =====================================================
     FETCH CAR
  ===================================================== */

  useEffect(() => {
    let active = true;

    const loadCar = async () => {
      try {
        setLoading(true);
        setLoadError("");
        setCar(null);
        setPricing(null);
        setPricingError("");
        setActiveImage(0);

        if (!id) {
          throw new Error("Car ID is missing.");
        }

        const vehicle = await fetchVehicleById(id, {
          tenantId: TENANT_ID,
        });

        if (!active) return;

        if (!vehicle) {
          setCar(null);
          return;
        }

        setCar(vehicle);
      } catch (error) {
        console.error("Error fetching RentoCar vehicle:", error);

        if (active) {
          setCar(null);
          setLoadError(
            error?.message || "Unable to load car details."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    loadCar();

    return () => {
      active = false;
    };
  }, [id]);

  /* =====================================================
     LOAD ASSIGNED PRICING PROFILE
  ===================================================== */

  useEffect(() => {
    let active = true;

    const loadPricing = async () => {
      if (!car) return;

      const profileId = String(car.pricingProfileId || "").trim();

      if (!profileId) {
        setPricing(null);
        setPricingError(
          "No pricing profile is assigned to this vehicle. Please contact RentoCar."
        );
        return;
      }

      try {
        setPricingLoading(true);
        setPricingError("");

        const result = await loadWebsitePricing({
          tenantId: TENANT_ID,
          pricingProfileId: profileId,
        });

        if (!active) return;

        if (!result?.profile) {
          throw new Error("The vehicle pricing profile could not be found.");
        }

        setPricing(result);
      } catch (error) {
        console.error("RentoCar pricing profile error:", error);

        if (active) {
          setPricing(null);
          setPricingError(
            error?.message || "Unable to load rental pricing."
          );
        }
      } finally {
        if (active) setPricingLoading(false);
      }
    };

    loadPricing();

    return () => {
      active = false;
    };
  }, [car]);

  /* =====================================================
     SAFE CAR DATA
  ===================================================== */

  const carName = useMemo(() => {
    if (!car) return "Vehicle";

    return (
      normalizeText(car.name) ||
      [
        car.make,
        car.model,
        car.variant,
      ].filter(Boolean).join(" ") ||
      "Vehicle"
    );
  }, [car]);

  const carLocation = useMemo(
    () =>
      normalizeText(car?.location) ||
      normalizeText(car?.city) ||
      "Pune, India",
    [car]
  );

  const carType = useMemo(
    () =>
      normalizeText(car?.type) ||
      normalizeText(car?.vehicleType) ||
      "Car",
    [car]
  );

  const transmission = normalizeText(
    car?.transmission,
    "Manual"
  );

  const fuel = normalizeText(
    car?.fuel,
    normalizeText(car?.fuelType, "Petrol")
  );

  const seats = Number(car?.seats) || 5;
  const rating = Number(car?.rating) || 0;

  const trips =
    Number(car?.trips) ||
    Number(car?.totalTrips) ||
    0;

  const pricingProfileId = normalizeText(car?.pricingProfileId);

  const description =
    normalizeText(car?.description) ||
    `Rent ${carName} in ${carLocation} with RentoCar. Enjoy a convenient self-drive car rental experience.`;

  /* =====================================================
     PRICING PACKAGES
  ===================================================== */

  const hourlyPackages = useMemo(() => {
    if (!pricing?.profile) return [];

    return getPackagesForRentalType(
      pricing.profile,
      "hourly"
    ).filter((item) => {
      if (item?.isActive === false) return false;

      return getPackageId(item) && getPackageRate(item, "hourly") !== null;
    });
  }, [pricing]);

  const dailyPackages = useMemo(() => {
    if (!pricing?.profile) return [];

    return getPackagesForRentalType(
      pricing.profile,
      "daily"
    ).filter((item) => {
      if (item?.isActive === false) return false;

      return getPackageId(item) && getPackageRate(item, "daily") !== null;
    });
  }, [pricing]);

  const availablePackages =
    rentalType === "hourly"
      ? hourlyPackages
      : dailyPackages;

  const selectedPackage = useMemo(
    () =>
      availablePackages.find(
        (item) => getPackageId(item) === selectedPackageId
      ) || availablePackages[0] || null,
    [availablePackages, selectedPackageId]
  );

  const selectedRate = selectedPackage
    ? getPackageRate(selectedPackage, rentalType)
    : null;

  const startingPrice = useMemo(() => {
    const packages =
      rentalType === "hourly"
        ? hourlyPackages
        : dailyPackages;

    const rates = packages
      .map((item) => getPackageRate(item, rentalType))
      .filter((value) => value !== null);

    return rates.length ? Math.min(...rates) : null;
  }, [hourlyPackages, dailyPackages, rentalType]);

  const hasPricing = selectedRate !== null;

  /* =====================================================
     PACKAGE SELECTION
  ===================================================== */

  useEffect(() => {
    if (!availablePackages.length) {
      setSelectedPackageId("");
      return;
    }

    const currentExists = availablePackages.some(
      (item) => getPackageId(item) === selectedPackageId
    );

    if (!currentExists) {
      setSelectedPackageId(getPackageId(availablePackages[0]));
    }
  }, [availablePackages, selectedPackageId]);

  const handleRentalTypeChange = (type) => {
    setRentalType(type);
    setSelectedPackageId("");
    setBookingDateError("");
  };

  /* =====================================================
     FEATURES
  ===================================================== */

  const features = useMemo(() => {
    if (!Array.isArray(car?.features)) return [];

    return car.features.filter(
      (feature) =>
        feature !== null &&
        feature !== undefined &&
        String(feature).trim() !== ""
    );
  }, [car?.features]);

  /* =====================================================
     IMAGES
  ===================================================== */

  const carImages = useMemo(() => {
    if (!car) return ["/logo.png"];

    const images = [];

    if (car.image) images.push(car.image);

    if (Array.isArray(car.images)) {
      images.push(...car.images);
    }

    if (car.imageUrl) images.push(car.imageUrl);

    if (Array.isArray(car.imageUrls)) {
      images.push(...car.imageUrls);
    }

    if (Array.isArray(car.photos)) {
      images.push(...car.photos);
    }

    const cleanImages = uniqueImages(images);

    return cleanImages.length ? cleanImages : ["/logo.png"];
  }, [car]);

  const safeActiveImage =
    activeImage >= 0 && activeImage < carImages.length
      ? activeImage
      : 0;

  const currentImage =
    carImages[safeActiveImage] || "/logo.png";

  /* =====================================================
     SEO
  ===================================================== */

  const seoPriceText =
    startingPrice !== null
      ? `Starting from ₹${formatPrice(startingPrice)} per ${rentalType === "hourly" ? "hour" : "day"}.`
      : "View available rental packages.";

  const seoTitle =
    `${carName} for Rent in ${carLocation} | RentoCar`;

  const seoDescription =
    `Rent ${carName} in ${carLocation} with RentoCar. ` +
    `${carType}, ${transmission}, ${fuel}, ${seats} seats. ` +
    `${seoPriceText} Book your self-drive car today.`;

  /* =====================================================
     IMAGE NAVIGATION
  ===================================================== */

  const showPreviousImage = useCallback(() => {
    if (carImages.length <= 1) return;

    setActiveImage((current) =>
      current === 0 ? carImages.length - 1 : current - 1
    );
  }, [carImages.length]);

  const showNextImage = useCallback(() => {
    if (carImages.length <= 1) return;

    setActiveImage((current) =>
      current === carImages.length - 1 ? 0 : current + 1
    );
  }, [carImages.length]);

  /* =====================================================
     DATE HANDLERS
  ===================================================== */

  const handlePickupDateChange = (event) => {
    const value = event.target.value;

    setPickupDate(value);
    setBookingDateError("");

    if (dropDate && value > dropDate) {
      setDropDate(value);
    }
  };

  const handleDropDateChange = (event) => {
    setDropDate(event.target.value);
    setBookingDateError("");
  };

  const handlePickupTimeChange = (event) => {
    setPickupTime(event.target.value);
    setBookingDateError("");
  };

  const handleDropTimeChange = (event) => {
    setDropTime(event.target.value);
    setBookingDateError("");
  };

  /* =====================================================
     VALIDATE BOOKING DATES
  ===================================================== */

  const validateBookingDates = () => {
    if (!pickupDate || !dropDate) {
      return {
        valid: false,
        message: "Please select pickup and return dates.",
      };
    }

    if (pickupDate < today) {
      return {
        valid: false,
        message: "Pickup date cannot be in the past.",
      };
    }

    if (dropDate < today) {
      return {
        valid: false,
        message: "Return date cannot be in the past.",
      };
    }

    const pickupDateTime = toRentalDateTime(
      pickupDate,
      pickupTime
    );

    const returnDateTime = toRentalDateTime(
      dropDate,
      dropTime
    );

    if (!pickupDateTime || !returnDateTime) {
      return {
        valid: false,
        message: "Please select valid pickup and return times.",
      };
    }

    if (returnDateTime <= pickupDateTime) {
      return {
        valid: false,
        message:
          "Return date and time must be after pickup date and time.",
      };
    }

    return {
      valid: true,
      pickupDateTime,
      returnDateTime,
    };
  };

  /* =====================================================
     BOOK NOW
  ===================================================== */

  const handleBookNow = async () => {
    setBookingDateError("");

    if (!car?.id) {
      setBookingDateError("Vehicle information is unavailable.");
      return;
    }

    if (!pricingProfileId || !pricing) {
      setBookingDateError(
        pricingError ||
          "Rental pricing is unavailable for this vehicle."
      );
      return;
    }

    if (!selectedPackage || !selectedPackageId || !hasPricing) {
      setBookingDateError(
        "Please select an available rental package."
      );
      return;
    }

    const validation = validateBookingDates();

    if (!validation.valid) {
      setBookingDateError(validation.message);
      return;
    }

    const {
      pickupDateTime,
      returnDateTime,
    } = validation;

    setCheckingAvailability(true);

    try {
      const availability = await checkVehicleAvailability({
        vehicleId: car.id,
        requestedPickup: pickupDateTime,
        requestedReturn: returnDateTime,
        tenantId: TENANT_ID,
      });

      if (!availability.isAvailable) {
        setBookingDateError(
          "This vehicle is already booked for part of your selected time. Please choose another time."
        );
        return;
      }

      const bookingParams = new URLSearchParams({
        pickupDate,
        pickupTime,
        returnDate: dropDate,
        returnTime: dropTime,
        rentalType,
        pricingProfileId,
        kmPackageId: selectedPackageId,
        kmPackageName: getPackageName(selectedPackage),
      });

      navigate(
        `/booking/${car.id}?${bookingParams.toString()}`,
        {
          state: {
            car,

            pickupDate,
            dropDate,

            pickupTime,
            dropTime,

            pickupDateTime: pickupDateTime.toISOString(),
            returnDateTime: returnDateTime.toISOString(),

            carId: car.id,
            tenantId: TENANT_ID,

            pricingProfileId,
            rentalType,

            kmPackageId: selectedPackageId,
            kmPackageName: getPackageName(selectedPackage),

            selectedPackage,
            pricingProfile: pricing.profile,
            pricingConfig: pricing.config,

            startingPrice: selectedRate,
          },
        }
      );
    } catch (error) {
      console.error(
        "RentoCar availability check failed:",
        error
      );

      setBookingDateError(
        error?.message ||
          "We couldn't verify availability. Please try again."
      );
    } finally {
      setCheckingAvailability(false);
    }
  };

  /* =====================================================
     RENTAL POLICIES
  ===================================================== */

  const handleViewPolicies = () => {
    const policyElement = document.getElementById("policies");

    if (policyElement) {
      policyElement.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    } else {
      navigate("/#policies");
    }
  };

  /* =====================================================
     LOADING
  ===================================================== */

  if (loading) {
    return (
      <main className="car-detail-page">
        <div className="car-detail-loading">
          <div className="car-loading-spinner" />
          <h2>Loading car details...</h2>
          <p>Please wait a moment.</p>
        </div>
      </main>
    );
  }

  /* =====================================================
     CAR NOT FOUND
  ===================================================== */

  if (!car) {
    return (
      <main className="car-detail-page">
        <SEO
          title="Car Not Found | RentoCar"
          description="The requested car could not be found on RentoCar."
          canonical={`/cars/${id || ""}`}
          noIndex
        />

        <div className="car-not-found">
          <h1>Car not found</h1>

          <p>
            {loadError ||
              "Sorry, the car you are looking for is not available."}
          </p>

          <button
            type="button"
            onClick={() => navigate("/cars")}
          >
            Browse Cars
          </button>
        </div>
      </main>
    );
  }

  /* =====================================================
     MAIN JSX
  ===================================================== */

  return (
    <main className="car-detail-page">

      <SEO
        title={seoTitle}
        description={seoDescription}
        canonical={`/cars/${car.id}`}
        image={currentImage}
      />

      {/* BACK BUTTON */}

      <button
        type="button"
        className="car-detail-back"
        onClick={() => navigate("/cars")}
      >
        ← Back to Cars
      </button>

      {/* MAIN LAYOUT */}

      <div className="car-detail-layout">

        {/* LEFT SIDE */}

        <div className="car-detail-left">

          {/* IMAGE GALLERY */}

          <div className="car-detail-gallery">
            <div className="car-detail-main-image">
              <img
                src={currentImage}
                alt={`${carName} for rent in ${carLocation}`}
                loading="eager"
                onError={(event) => {
                  event.currentTarget.onerror = null;
                  event.currentTarget.src = "/logo.png";
                }}
              />

              {carImages.length > 1 && (
                <>
                  <button
                    type="button"
                    className="gallery-arrow left"
                    onClick={showPreviousImage}
                    aria-label="Previous car image"
                  >
                    ‹
                  </button>

                  <button
                    type="button"
                    className="gallery-arrow right"
                    onClick={showNextImage}
                    aria-label="Next car image"
                  >
                    ›
                  </button>

                  <div className="gallery-counter">
                    {safeActiveImage + 1} / {carImages.length}
                  </div>
                </>
              )}
            </div>

            {/* THUMBNAILS */}

            {carImages.length > 1 && (
              <div className="car-name-thumbs">
                {carImages.map((imageUrl, index) => (
                  <button
                    type="button"
                    key={`${imageUrl}-${index}`}
                    className={`thumb ${
                      index === safeActiveImage ? "active" : ""
                    }`}
                    onClick={() => setActiveImage(index)}
                    aria-label={`View car image ${index + 1}`}
                  >
                    <img
                      src={imageUrl}
                      alt={`${carName} thumbnail ${index + 1}`}
                      loading="lazy"
                      onError={(event) => {
                        event.currentTarget.onerror = null;
                        event.currentTarget.src = "/logo.png";
                      }}
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* CAR INFORMATION */}

          <div className="car-detail-info">

            <div className="car-detail-title-row">
              <div>
                <h1>{carName}</h1>

                <div className="car-detail-meta">
                  <span>{carType}</span>
                  <span>•</span>
                  <span>{transmission}</span>
                  <span>•</span>
                  <span>{fuel}</span>
                  <span>•</span>
                  <span>{seats} Seats</span>
                </div>

                <div className="car-location">
                  📍 {carLocation}
                </div>
              </div>

              {/* RATING */}

              <div className="car-detail-rating-box">
                <div className="rating-star">★</div>

                <div>
                  <strong>
                    {rating > 0 ? rating.toFixed(1) : "New"}
                  </strong>

                  <span>
                    {trips > 0
                      ? `${trips} trips`
                      : "Available now"}
                  </span>
                </div>
              </div>
            </div>

            {/* DESCRIPTION */}

            <div className="car-detail-description">
              <p>{description}</p>
            </div>

            {/* FEATURES */}

            {features.length > 0 && (
              <div className="car-detail-features">
                {features.map((feature, index) => (
                  <span
                    className="feature-chip"
                    key={`${String(feature)}-${index}`}
                  >
                    ✓ {String(feature)}
                  </span>
                ))}
              </div>
            )}

            {/* SPECIFICATIONS */}

            <section className="car-spec-section">
              <div className="section-heading">
                <div>
                  <span className="section-eyebrow">
                    CAR DETAILS
                  </span>

                  <h2>Specifications</h2>
                </div>

                <span className="photo-count">
                  {carImages.length}{" "}
                  {carImages.length === 1 ? "Photo" : "Photos"}
                </span>
              </div>

              <div className="car-spec-grid">
                <div className="spec-item">
                  <span>⚙️</span>
                  <div>
                    <small>Transmission</small>
                    <strong>{transmission}</strong>
                  </div>
                </div>

                <div className="spec-item">
                  <span>⛽</span>
                  <div>
                    <small>Fuel</small>
                    <strong>{fuel}</strong>
                  </div>
                </div>

                <div className="spec-item">
                  <span>👥</span>
                  <div>
                    <small>Seats</small>
                    <strong>{seats} People</strong>
                  </div>
                </div>

                <div className="spec-item">
                  <span>🚗</span>
                  <div>
                    <small>Car Type</small>
                    <strong>{carType}</strong>
                  </div>
                </div>
              </div>
            </section>

            {/* PRICING PACKAGE INFORMATION */}

            <section className="car-spec-section">
              <div className="section-heading">
                <div>
                  <span className="section-eyebrow">
                    RENTAL PRICING
                  </span>
                  <h2>Available packages</h2>
                </div>
              </div>

              {pricingLoading ? (
                <p>Loading rental packages...</p>
              ) : pricingError ? (
                <p role="alert">{pricingError}</p>
              ) : (
                <>
                  <div className="car-detail-meta">
                    {dailyPackages.length > 0 && (
                      <span>
                        {dailyPackages.length} daily{" "}
                        {dailyPackages.length === 1 ? "package" : "packages"}
                      </span>
                    )}

                    {hourlyPackages.length > 0 && (
                      <span>
                        {hourlyPackages.length} hourly{" "}
                        {hourlyPackages.length === 1 ? "package" : "packages"}
                      </span>
                    )}
                  </div>

                  {availablePackages.length > 0 ? (
                    <div className="car-spec-grid">
                      {availablePackages.map((item) => {
                        const packageId = getPackageId(item);
                        const packageRate = getPackageRate(
                          item,
                          rentalType
                        );

                        const selected =
                          packageId === selectedPackageId;

                        return (
                          <button
                            type="button"
                            key={packageId}
                            className={`panel-option ${
                              selected ? "selected" : ""
                            }`}
                            onClick={() =>
                              setSelectedPackageId(packageId)
                            }
                            aria-pressed={selected}
                          >
                            <div className="panel-option-text">
                              <strong>{getPackageName(item)}</strong>
                              <p>{getPackageDescription(item)}</p>
                            </div>

                            <span className="panel-option-price">
                              ₹{formatPrice(packageRate)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <p>
                      No active {rentalType} packages are available
                      for this vehicle.
                    </p>
                  )}
                </>
              )}
            </section>

          </div>
        </div>

        {/* RIGHT BOOKING PANEL */}

        <aside className="car-detail-panel">

          {/* TRIP CARD */}

          <div className="trip-card">
            <div className="trip-card-header">
              <div>
                <span className="trip-eyebrow">
                  YOUR TRIP
                </span>
                <h3>Plan your journey</h3>
              </div>

              <span className="edit-badge">
                Flexible
              </span>
            </div>

            {/* PICKUP DATE AND TIME */}

            <div className="date-time-row">
              <div className="date-time-icon">📅</div>

              <div className="date-time-content">
                <span>START DATE &amp; TIME</span>

                <div className="date-time-inputs">
                  <input
                    type="date"
                    aria-label="Start date"
                    value={pickupDate}
                    min={today}
                    onChange={handlePickupDateChange}
                  />

                  <select
                    value={pickupTime}
                    aria-label="Start time"
                    onChange={handlePickupTimeChange}
                  >
                    <option value="08:00">08:00 AM</option>
                    <option value="10:00">10:00 AM</option>
                    <option value="12:00">12:00 PM</option>
                    <option value="14:00">02:00 PM</option>
                    <option value="16:00">04:00 PM</option>
                    <option value="18:00">06:00 PM</option>
                    <option value="20:00">08:00 PM</option>
                  </select>
                </div>
              </div>
            </div>

            {/* RETURN DIVIDER */}

            <div className="trip-divider">
              <span />
              RETURN
              <span />
            </div>

            {/* RETURN DATE AND TIME */}

            <div className="date-time-row">
              <div className="date-time-icon">📅</div>

              <div className="date-time-content">
                <span>RETURN DATE &amp; TIME</span>

                <div className="date-time-inputs">
                  <input
                    type="date"
                    aria-label="Return date"
                    value={dropDate}
                    min={pickupDate || today}
                    onChange={handleDropDateChange}
                  />

                  <select
                    value={dropTime}
                    aria-label="Return time"
                    onChange={handleDropTimeChange}
                  >
                    <option value="08:00">08:00 AM</option>
                    <option value="10:00">10:00 AM</option>
                    <option value="12:00">12:00 PM</option>
                    <option value="14:00">02:00 PM</option>
                    <option value="16:00">04:00 PM</option>
                    <option value="18:00">06:00 PM</option>
                    <option value="20:00">08:00 PM</option>
                  </select>
                </div>
              </div>
            </div>

            {/* PICKUP LOCATION */}

            <div className="trip-location">
              <span>📍</span>
              <div>
                <small>PICKUP LOCATION</small>
                <strong>{carLocation}</strong>
              </div>
            </div>

            {/* BOOKING ERROR */}

            {bookingDateError && (
              <p
                role="alert"
                className="booking-date-error"
              >
                {bookingDateError}
              </p>
            )}
          </div>

          {/* RENTAL OPTION */}

          <div className="panel-card">
            <div className="panel-row panel-row-header">
              <h3>Rental option</h3>
              <span className="panel-price">
                {hasPricing
                  ? `₹${formatPrice(selectedRate)}`
                  : "—"}
              </span>
            </div>

            <div className="panel-option">
              <label>
                <input
                  type="radio"
                  name="rental-type"
                  value="daily"
                  checked={rentalType === "daily"}
                  onChange={() => handleRentalTypeChange("daily")}
                  disabled={dailyPackages.length === 0}
                />
                <span>Daily rental</span>
              </label>
            </div>

            <div className="panel-option">
              <label>
                <input
                  type="radio"
                  name="rental-type"
                  value="hourly"
                  checked={rentalType === "hourly"}
                  onChange={() => handleRentalTypeChange("hourly")}
                  disabled={hourlyPackages.length === 0}
                />
                <span>Hourly rental</span>
              </label>
            </div>

            {availablePackages.length > 0 && (
              <div className="field">
                <label htmlFor="rental-package">
                  Select package
                </label>

                <select
                  id="rental-package"
                  value={selectedPackageId}
                  onChange={(event) =>
                    setSelectedPackageId(event.target.value)
                  }
                >
                  {availablePackages.map((item) => (
                    <option
                      key={getPackageId(item)}
                      value={getPackageId(item)}
                    >
                      {getPackageName(item)} — ₹
                      {formatPrice(getPackageRate(item, rentalType))}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {selectedPackage && (
              <p className="panel-subtext">
                {getPackageDescription(selectedPackage)}
                {Number(selectedPackage.extraKmRate) > 0
                  ? ` · Extra km ₹${formatPrice(selectedPackage.extraKmRate)}/km`
                  : ""}
              </p>
            )}

            <p className="panel-subtext">
              Fuel and additional charges may apply according
              to the rental terms.
            </p>

            <button
              type="button"
              className="panel-link"
              onClick={handleViewPolicies}
            >
              View rental policies
            </button>

            <p className="panel-footnote">
              ✓ Final booking amount is calculated on the booking page.
            </p>
          </div>

          {/* PRICE SUMMARY */}

          <div className="panel-total">
            <div>
              <span>Starting price</span>

              <small>
                {rentalType === "hourly"
                  ? "Per hour • Taxes may apply"
                  : "Per day • Taxes may apply"}
              </small>
            </div>

            <strong>
              {hasPricing
                ? `₹${formatPrice(selectedRate)}`
                : "Unavailable"}
            </strong>
          </div>

          {/* BOOK BUTTON */}

          <button
            type="button"
            className="panel-book-btn"
            onClick={handleBookNow}
            disabled={
              checkingAvailability ||
              pricingLoading ||
              !hasPricing
            }
          >
            {checkingAvailability
              ? "Checking availability..."
              : pricingLoading
                ? "Loading pricing..."
                : !hasPricing
                  ? "Pricing unavailable"
                  : "Book This Car"}

            <span>→</span>
          </button>

          <p className="secure-booking">
            🔒 Secure booking • RentoCar
          </p>
        </aside>
      </div>

      {/* SEO CONTENT */}

      <section className="car-seo-content">
        <div className="section-heading">
          <div>
            <span className="section-eyebrow">
              RENTOCAR
            </span>

            <h2>
              {carName} for Rent in {carLocation}
            </h2>
          </div>
        </div>

        <p>
          Looking to rent a {carType.toLowerCase()} in{" "}
          {carLocation}? Book the {carName} with RentoCar
          and enjoy a convenient self-drive rental experience.
        </p>

        <p>
          This {carName} comes with{" "}
          {transmission.toLowerCase()} transmission,{" "}
          {fuel.toLowerCase()} fuel and {seats} seats.
          {startingPrice !== null && (
            <>
              {" "}Rental packages start from{" "}
              <strong>
                ₹{formatPrice(startingPrice)} per{" "}
                {rentalType === "hourly" ? "hour" : "day"}.
              </strong>
            </>
          )}
        </p>

        {features.length > 0 && (
          <p>
            Available features include{" "}
            {features.map((feature, index) => (
              <React.Fragment
                key={`${String(feature)}-${index}`}
              >
                <strong>{String(feature)}</strong>
                {index < features.length - 1 ? ", " : "."}
              </React.Fragment>
            ))}
          </p>
        )}
      </section>
    </main>
  );
}
