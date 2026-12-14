
import React from "react";
import { Link } from "react-router-dom";
import "./CarCard.css";

/* =====================================================
   HELPERS
===================================================== */

const formatPrice = (value) =>
  Number(value || 0).toLocaleString("en-IN", {
    maximumFractionDigits: 0,
  });

const getCarName = (car) =>
  car.name ||
  [car.make, car.model, car.variant].filter(Boolean).join(" ") ||
  "Vehicle";

const getCarImage = (car) =>
  car.imageUrl ||
  car.image ||
  car.images?.[0] ||
  "/logo.png";

const getCarType = (car) =>
  car.vehicleType || car.type || "Car";

const getStartingPrice = (car, startingPrice) => {
  const suppliedPrice = Number(startingPrice ?? car.startingPrice);

  if (
    Number.isFinite(suppliedPrice) &&
    suppliedPrice >= 0 &&
    (startingPrice !== undefined || car.startingPrice !== undefined)
  ) {
    return suppliedPrice;
  }

  // Do not use old pricePerDay/dailyRate as a fallback.
  // The assigned pricing profile is the source of rental pricing.
  return null;
};

/* =====================================================
   CAR CARD
===================================================== */

export default function CarCard({
  car,
  bookingSearch = {},
  startingPrice,
  startingPriceType,
  pricingLabel,
  hasWebsitePricing,
  pricingError,
}) {
  if (!car) return null;

  const name = getCarName(car);
  const image = getCarImage(car);

  const price = getStartingPrice(car, startingPrice);

  const priceType =
    startingPriceType ||
    car.startingPriceType ||
    "daily";

  const priceAvailable =
    hasWebsitePricing !== undefined
      ? hasWebsitePricing && price !== null
      : price !== null;

  const priceUnit =
    priceType === "hourly" ? "/hour" : "/day";

  const displayPrice =
    pricingLabel ||
    (priceAvailable
      ? `₹${formatPrice(price)}`
      : "Price unavailable");

  /* =====================================================
     DETAILS URL
  ===================================================== */

  const params = new URLSearchParams();

  if (bookingSearch.pickupDate) {
    params.set("pickupDate", bookingSearch.pickupDate);
  }

  if (bookingSearch.pickupTime) {
    params.set("pickupTime", bookingSearch.pickupTime);
  }

  if (bookingSearch.dropDate) {
    params.set("returnDate", bookingSearch.dropDate);
  }

  if (bookingSearch.dropTime) {
    params.set("returnTime", bookingSearch.dropTime);
  }

  const search = params.toString();

  const href = `/cars/${car.id}${search ? `?${search}` : ""}`;

  /* =====================================================
     RENDER
  ===================================================== */

  return (
    <article className="rentocar-vehicle-card">
      <Link
        to={href}
        className="rentocar-vehicle-card__link"
        aria-label={`View ${name}`}
      >
        {/* IMAGE */}

        <div className="rentocar-vehicle-card__image-wrap">
          <img
            src={image}
            alt={`${name} for rent`}
            loading="lazy"
            onError={(event) => {
              event.currentTarget.onerror = null;
              event.currentTarget.src = "/logo.png";
            }}
          />

          <span className="rentocar-vehicle-card__type">
            {getCarType(car)}
          </span>

          {car.isFeatured && (
            <span className="rentocar-vehicle-card__featured">
              Featured
            </span>
          )}
        </div>

        {/* BODY */}

        <div className="rentocar-vehicle-card__body">
          <div className="rentocar-vehicle-card__heading">
            <h3>{name}</h3>

            <span className="rentocar-vehicle-card__price">
              {priceAvailable ? (
                <>
                  ₹{formatPrice(price)}
                  <small>{priceUnit}</small>
                </>
              ) : (
                <small>
                  Price unavailable
                </small>
              )}
            </span>
          </div>

          {/* VEHICLE META */}

          <p className="rentocar-vehicle-card__meta">
            {car.transmission || "Manual"}
            <span>·</span>
            {car.fuelType || car.fuel || "Petrol"}
            <span>·</span>
            {Number(car.seats) || 5} seats
          </p>

          {/* LOCATION */}

          <p className="rentocar-vehicle-card__location">
            ⌖ {car.location || car.branchCode || "Pune"}
          </p>

          {/* PACKAGE INFO */}

          {priceAvailable && (
            <p className="rentocar-vehicle-card__pricing-info">
              Starting rental price
              {priceType === "hourly" ? " per hour" : " per day"}
            </p>
          )}

          {!priceAvailable && (
            <p
              className="rentocar-vehicle-card__pricing-info"
              title={pricingError || "No active pricing package is available."}
            >
              Contact us for pricing
            </p>
          )}

          {/* CTA */}

          <span className="rentocar-vehicle-card__cta">
            View vehicle
            <span aria-hidden="true">→</span>
          </span>
        </div>
      </Link>
    </article>
  );
}
