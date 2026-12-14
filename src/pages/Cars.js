
import React, { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";

import CarCard from "../components/CarCard";

import {
  fetchRentableVehicles,
  fetchAvailableVehicles,
  toRentalDateTime,
} from "../services/rentoCarBookingService";

import {
  loadWebsitePricing,
  getPackagesForRentalType,
} from "../services/rentoCarPricingService";

import "./Cars.css";

/* =====================================================
   SEO CONFIGURATION
===================================================== */

const SITE_URL = "https://www.rentocar.in";
const PAGE_URL = `${SITE_URL}/cars`;

const SEO_TITLE =
  "Cars for Rent in Pune | Self Drive Cars | RentoCar";

const SEO_DESCRIPTION =
  "Explore cars for rent in Pune with RentoCar. Choose from reliable self-drive cars, compare prices, filter by car type and find the right car for your journey.";

const SEO_KEYWORDS =
  "cars for rent in Pune, self drive cars Pune, car rental Pune, rent a car in Pune, self drive car rental Pune, RentoCar cars, hatchback SUV sedan rental Pune";

/* =====================================================
   SEO HELPERS
===================================================== */

function setMeta(attr, key, content) {
  let tags = Array.from(
    document.head.querySelectorAll(`meta[${attr}="${key}"]`)
  );

  const created = tags.length === 0;

  if (created) {
    const tag = document.createElement("meta");
    tag.setAttribute(attr, key);
    document.head.appendChild(tag);
    tags = [tag];
  }

  const previous = tags.map((tag) => tag.getAttribute("content"));

  tags.forEach((tag) => {
    tag.setAttribute("content", content);
  });

  return () => {
    tags.forEach((tag, index) => {
      if (created) {
        tag.remove();
      } else if (previous[index] === null) {
        tag.removeAttribute("content");
      } else {
        tag.setAttribute("content", previous[index]);
      }
    });
  };
}

function setCanonical(url) {
  let links = Array.from(
    document.head.querySelectorAll('link[rel="canonical"]')
  );

  const created = links.length === 0;

  if (created) {
    const link = document.createElement("link");
    link.setAttribute("rel", "canonical");
    document.head.appendChild(link);
    links = [link];
  }

  const previous = links.map((link) => link.getAttribute("href"));

  links.forEach((link) => {
    link.setAttribute("href", url);
  });

  return () => {
    links.forEach((link, index) => {
      if (created) {
        link.remove();
      } else if (previous[index] === null) {
        link.removeAttribute("href");
      } else {
        link.setAttribute("href", previous[index]);
      }
    });
  };
}

/* =====================================================
   HELPERS
===================================================== */

const normalizeValue = (value) =>
  String(value || "").trim().toLowerCase();

const getCarType = (car) =>
  String(car.type || car.vehicleType || "Other").trim();

const getCarLocation = (car) =>
  String(car.location || "Pune, India").trim();

const formatPrice = (value) =>
  Number(value || 0).toLocaleString("en-IN", {
    maximumFractionDigits: 0,
  });

/**
 * Load each unique pricing profile only once.
 *
 * Multiple cars can share the same pricing profile.
 * This avoids duplicate Firestore reads for those cars.
 */
async function attachPricingToCars(cars) {
  const profileIds = [
    ...new Set(
      cars
        .map((car) => String(car.pricingProfileId || "").trim())
        .filter(Boolean)
    ),
  ];

  const pricingResults = await Promise.all(
    profileIds.map(async (pricingProfileId) => {
      try {
        const pricing = await loadWebsitePricing({
          tenantId: "tenant_001",
          pricingProfileId,
        });

        const dailyPackages = getPackagesForRentalType(
          pricing.profile,
          "daily"
        );

        const hourlyPackages = getPackagesForRentalType(
          pricing.profile,
          "hourly"
        );

        const dailyPrices = dailyPackages
          .map((item) => Number(item.dailyRate))
          .filter((price) => Number.isFinite(price) && price >= 0);

        const hourlyPrices = hourlyPackages
          .map((item) => Number(item.hourlyRate))
          .filter((price) => Number.isFinite(price) && price >= 0);

        const hasDailyPrice = dailyPrices.length > 0;
        const hasHourlyPrice = hourlyPrices.length > 0;

        const startingPrice = hasDailyPrice
          ? Math.min(...dailyPrices)
          : hasHourlyPrice
            ? Math.min(...hourlyPrices)
            : null;

        return [
          pricingProfileId,
          {
            pricing,
            dailyPackages,
            hourlyPackages,
            startingPrice,
            startingPriceType: hasDailyPrice
              ? "daily"
              : hasHourlyPrice
                ? "hourly"
                : null,
            pricingError: null,
          },
        ];
      } catch (error) {
        console.error(
          `Pricing profile ${pricingProfileId} could not be loaded:`,
          error
        );

        return [
          pricingProfileId,
          {
            pricing: null,
            dailyPackages: [],
            hourlyPackages: [],
            startingPrice: null,
            startingPriceType: null,
            pricingError:
              error?.message || "Unable to load pricing.",
          },
        ];
      }
    })
  );

  const pricingByProfileId = new Map(pricingResults);

  return cars.map((car) => {
    const pricingProfileId = String(car.pricingProfileId || "").trim();

    const result = pricingByProfileId.get(pricingProfileId);

    if (!result) {
      return {
        ...car,
        websitePricing: null,
        dailyPackages: [],
        hourlyPackages: [],
        startingPrice: null,
        startingPriceType: null,
        pricingError: pricingProfileId
          ? "Pricing profile not loaded."
          : "No pricing profile assigned to this car.",
        hasWebsitePricing: false,
      };
    }

    const hasWebsitePricing =
      Boolean(result.pricing) && result.startingPrice !== null;

    return {
      ...car,

      websitePricing: result.pricing,

      dailyPackages: result.dailyPackages,
      hourlyPackages: result.hourlyPackages,

      startingPrice: result.startingPrice,
      startingPriceType: result.startingPriceType,

      pricingError: result.pricingError,

      hasWebsitePricing,

      // Compatibility fields for existing CarCard components.
      // Only set the daily fields when a valid daily package exists.
      pricePerDay:
        result.startingPriceType === "daily"
          ? result.startingPrice
          : null,

      dailyRate:
        result.startingPriceType === "daily"
          ? result.startingPrice
          : null,

      hourlyRate:
        result.startingPriceType === "hourly"
          ? result.startingPrice
          : null,

      pricingLabel:
        result.startingPriceType === "daily"
          ? `₹${formatPrice(result.startingPrice)} / day`
          : result.startingPriceType === "hourly"
            ? `₹${formatPrice(result.startingPrice)} / hour`
            : "Price unavailable",
    };
  });
}

/**
 * Used for price sorting.
 * Cars without an active pricing package are placed last.
 */
const getCarPrice = (car) => {
  const price = Number(car.startingPrice);

  return Number.isFinite(price) && price >= 0
    ? price
    : Number.POSITIVE_INFINITY;
};

/* =====================================================
   CARS PAGE
===================================================== */

export default function Cars() {
  const [searchParams] = useSearchParams();

  const searchParamsKey = searchParams.toString();

  /* =====================================================
     STATE
  ===================================================== */

  const [cars, setCars] = useState([]);

  const [loading, setLoading] = useState(true);

  const [loadError, setLoadError] = useState("");

  const [locationFilter, setLocationFilter] = useState(
    searchParams.get("location") || "All"
  );

  const [typeFilter, setTypeFilter] = useState(
    searchParams.get("type") || "All"
  );

  const [sortBy, setSortBy] = useState("popular");

  /* =====================================================
     READ SEARCH PARAMETERS
  ===================================================== */

  const pickupDate = searchParams.get("pickupDate") || "";
  const returnDate = searchParams.get("returnDate") || "";

  const pickupTime = searchParams.get("pickupTime") || "10:00";
  const returnTime = searchParams.get("returnTime") || "18:00";

  /* =====================================================
     SEO
  ===================================================== */

  useEffect(() => {
    const undos = [];
    const previousTitle = document.title;

    document.title = SEO_TITLE;

    undos.push(setMeta("name", "description", SEO_DESCRIPTION));
    undos.push(setMeta("name", "keywords", SEO_KEYWORDS));
    undos.push(setMeta("name", "robots", "index, follow"));
    undos.push(setMeta("name", "author", "RentoCar"));

    undos.push(setCanonical(PAGE_URL));

    undos.push(setMeta("property", "og:title", SEO_TITLE));
    undos.push(setMeta("property", "og:description", SEO_DESCRIPTION));
    undos.push(setMeta("property", "og:url", PAGE_URL));
    undos.push(setMeta("property", "og:type", "website"));

    return () => {
      undos.reverse().forEach((undo) => undo());
      document.title = previousTitle;
    };
  }, []);

  /* =====================================================
     SYNC FILTERS WITH URL
  ===================================================== */

  useEffect(() => {
    setLocationFilter(searchParams.get("location") || "All");
    setTypeFilter(searchParams.get("type") || "All");
  }, [searchParamsKey, searchParams]);

  /* =====================================================
     FETCH CARS + PRICING

     Firestore:
     tenants/{tenantId}/cars
     tenants/{tenantId}/bookings
     tenants/{tenantId}/pricing
     tenants/{tenantId}/pricingProfiles

     Pricing profiles are loaded once per unique profile ID.
  ===================================================== */

  useEffect(() => {
    let active = true;

    const load = async () => {
      try {
        setLoading(true);
        setLoadError("");

        const pickup = toRentalDateTime(pickupDate, pickupTime);
        const returned = toRentalDateTime(returnDate, returnTime);

        let vehicles = [];

        if (pickupDate && returnDate) {
          if (!pickup || !returned || returned <= pickup) {
            throw new Error(
              "Please select a valid pickup and return date/time."
            );
          }

          vehicles = await fetchAvailableVehicles({
            requestedPickup: pickup,
            requestedReturn: returned,
          });
        } else {
          vehicles = await fetchRentableVehicles();
        }

        if (!active) return;

        const pricedVehicles = await attachPricingToCars(
          Array.isArray(vehicles) ? vehicles : []
        );

        if (!active) return;

        setCars(pricedVehicles);
      } catch (error) {
        console.error("RentoCar cars loading error:", error);

        if (!active) return;

        setCars([]);

        setLoadError(
          error?.message ||
            "Unable to load cars right now. Please try again."
        );
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    load();

    return () => {
      active = false;
    };
  }, [
    pickupDate,
    returnDate,
    pickupTime,
    returnTime,
  ]);

  /* =====================================================
     LOCATIONS
  ===================================================== */

  const locations = useMemo(() => {
    const uniqueLocations = [
      ...new Set(
        cars
          .map(getCarLocation)
          .filter(Boolean)
      ),
    ];

    return ["All", ...uniqueLocations];
  }, [cars]);

  /* =====================================================
     CAR TYPES
  ===================================================== */

  const types = useMemo(() => {
    const uniqueTypes = [
      ...new Set(
        cars
          .map(getCarType)
          .filter(Boolean)
      ),
    ];

    return ["All", ...uniqueTypes];
  }, [cars]);

  /* =====================================================
     FILTER + SORT
  ===================================================== */

  const filteredCars = useMemo(() => {
    let result = cars.filter((car) => {
      const matchLocation =
        locationFilter === "All" ||
        normalizeValue(locationFilter) === "pune, india" ||
        normalizeValue(getCarLocation(car)) ===
          normalizeValue(locationFilter);

      const matchType =
        typeFilter === "All" ||
        normalizeValue(getCarType(car)) ===
          normalizeValue(typeFilter);

      return matchLocation && matchType;
    });

    if (sortBy === "price-low") {
      result = [...result].sort(
        (a, b) => getCarPrice(a) - getCarPrice(b)
      );
    }

    if (sortBy === "price-high") {
      result = [...result].sort(
        (a, b) => getCarPrice(b) - getCarPrice(a)
      );
    }

    if (sortBy === "rating") {
      result = [...result].sort(
        (a, b) =>
          (Number(b.rating) || 0) -
          (Number(a.rating) || 0)
      );
    }

    if (sortBy === "popular") {
      result = [...result].sort((a, b) => {
        if (a.isFeatured !== b.isFeatured) {
          return a.isFeatured ? -1 : 1;
        }

        return (
          (Number(a.sortOrder) || 0) -
          (Number(b.sortOrder) || 0)
        );
      });
    }

    return result;
  }, [
    cars,
    locationFilter,
    typeFilter,
    sortBy,
  ]);

  /* =====================================================
     RESET FILTERS
  ===================================================== */

  const resetFilters = () => {
    setLocationFilter("All");
    setTypeFilter("All");
    setSortBy("popular");
  };

  /* =====================================================
     RETRY
  ===================================================== */

  const retryLoading = () => {
    window.location.reload();
  };

  /* =====================================================
     RENDER
  ===================================================== */

  return (
    <div className="cars-page container section">

      {/* PAGE HEADER */}

      <div className="cars-header">
        <div>
          <span className="eyebrow">
            Browse cars for rent in Pune
          </span>

          <h1>
            Self-drive cars for rent in Pune
          </h1>

          <p className="cars-subtitle">
            Find your next ride. Compare prices, filter by
            car type and book the right self-drive car for
            your journey.
          </p>
        </div>
      </div>

      {/* FILTERS */}

      <div className="cars-filters">

        <div className="field">
          <label htmlFor="cars-location">
            City
          </label>

          <select
            id="cars-location"
            value={locationFilter}
            onChange={(event) =>
              setLocationFilter(event.target.value)
            }
          >
            {locations.map((location) => (
              <option
                key={location}
                value={location}
              >
                {location}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label htmlFor="cars-type">
            Car type
          </label>

          <select
            id="cars-type"
            value={typeFilter}
            onChange={(event) =>
              setTypeFilter(event.target.value)
            }
          >
            {types.map((type) => (
              <option
                key={type}
                value={type}
              >
                {type}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label htmlFor="cars-sort">
            Sort by
          </label>

          <select
            id="cars-sort"
            value={sortBy}
            onChange={(event) =>
              setSortBy(event.target.value)
            }
          >
            <option value="popular">
              Popular
            </option>

            <option value="price-low">
              Price: Low to High
            </option>

            <option value="price-high">
              Price: High to Low
            </option>

            <option value="rating">
              Top Rated
            </option>
          </select>
        </div>

      </div>

      {/* ACTIVE SEARCH DETAILS */}

      {(pickupDate || returnDate) && (
        <div className="cars-search-summary">
          <p>
            <strong>Pickup:</strong>{" "}
            {pickupDate || "Not selected"} at {pickupTime}
          </p>

          <p>
            <strong>Return:</strong>{" "}
            {returnDate || "Not selected"} at {returnTime}
          </p>
        </div>
      )}

      {/* RESULTS COUNT */}

      {!loading && !loadError && (
        <div className="cars-results-info">
          <p>
            Showing{" "}
            <strong>{filteredCars.length}</strong>{" "}
            {filteredCars.length === 1 ? "car" : "cars"}
          </p>
        </div>
      )}

      {/* LOADING */}

      {loading ? (
        <div className="cars-loading">
          <p>Loading cars and rental prices...</p>
        </div>
      ) : loadError ? (

        /* ERROR */

        <div className="cars-empty">
          <h3>We couldn't load vehicles</h3>

          <p>{loadError}</p>

          <button
            type="button"
            className="btn btn-primary"
            onClick={retryLoading}
          >
            Try Again
          </button>
        </div>

      ) : filteredCars.length > 0 ? (

        /* CAR GRID */

        <div className="car-grid">
          {filteredCars.map((car) => (
            <CarCard
              key={car.id}
              car={car}
              pricing={car.websitePricing}
              startingPrice={car.startingPrice}
              startingPriceType={car.startingPriceType}
              pricingLabel={car.pricingLabel}
              hasWebsitePricing={car.hasWebsitePricing}
              pricingError={car.pricingError}
              bookingSearch={{
                pickupDate,
                pickupTime,
                dropDate: returnDate,
                dropTime: returnTime,
              }}
            />
          ))}
        </div>

      ) : (

        /* EMPTY STATE */

        <div className="cars-empty">
          <h3>
            {cars.length === 0
              ? "No cars currently available"
              : "No cars match these filters"}
          </h3>

          <p>
            {cars.length === 0
              ? "Please check back later or try different pickup and return dates."
              : "Try changing the city or car type to see more cars."}
          </p>

          {(locationFilter !== "All" ||
            typeFilter !== "All") && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={resetFilters}
            >
              Clear Filters
            </button>
          )}
        </div>
      )}

    </div>
  );
}
