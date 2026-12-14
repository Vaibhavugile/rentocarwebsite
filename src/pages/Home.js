import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { fetchRentableVehicles } from "../services/rentoCarBookingService";
// ^ adjust this import to match wherever your Firebase app/db is
//   initialized in the project (e.g. "../firebaseConfig")
import "./Home.css";
import "./Home.booking-times.css";
// ^ adjust this path if Home.css lives in a different folder
//   than this component

/* =========================================================
   SEO CONFIG
========================================================= */

const SEO = {
  title: "Self-Drive Car Rental in Pune | Rentocar",
  description:
    "Rent self-drive vehicles in Pune with RentoCar. Browse live vehicle availability, compare rental rates and book online.",
  keywords:
    "self drive car rental Pune, rent a car Pune, self drive cars, car rental Pune, RentoCar",
  author: "Rentocar",
  publisher: "Rentocar",
  robots: "index, follow",
  lang: "en",
};

// Creates or updates a <meta> tag in <head>
function setMetaTag(attr, key, content) {
  let element = document.head.querySelector(
    `meta[${attr}="${key}"]`
  );

  if (!element) {
    element = document.createElement("meta");
    element.setAttribute(attr, key);
    document.head.appendChild(element);
  }

  element.setAttribute("content", content);
}

// Creates or updates a <link> tag in <head>
function setLinkTag(rel, href) {
  let element = document.head.querySelector(
    `link[rel="${rel}"]`
  );

  if (!element) {
    element = document.createElement("link");
    element.setAttribute("rel", rel);
    document.head.appendChild(element);
  }

  element.setAttribute("href", href);
}

// Pickup location is fixed to Pune only.
const locations = ["Pune, India"];

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const WEEK_DAYS = [
  "Sun",
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
];

/* =========================================================
   DATE HELPERS
========================================================= */

function getLocalDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function parseDate(dateString) {
  if (!dateString) return null;

  const [year, month, day] =
    dateString.split("-").map(Number);

  if (!year || !month || !day) return null;

  return new Date(year, month - 1, day);
}

function formatDisplayDate(dateString) {
  if (!dateString) return "Select date";

  const date = parseDate(dateString);

  if (!date) return "Select date";

  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}



/* =========================================================
   FLUTTER CAR MODEL ADAPTER
   The Flutter app stores cars with name/type/pricePerDay/image.
   Keep the UI independent from Firestore field naming.
========================================================= */
function normalizeWebsiteCar(car) {
  if (!car || !car.id) return null;

  const name =
    car.name ||
    [car.make, car.model, car.variant].filter(Boolean).join(" ") ||
    "Rental car";

  return {
    ...car,
    id: String(car.id),
    name,
    type: car.type || car.vehicleType || "Car",
    transmission: car.transmission || "",
    fuel: car.fuel || car.fuelType || "",
    seats: Number(car.seats || 0),
    pricePerDay: Number(car.pricePerDay ?? car.dailyRate ?? 0),
    image: car.image || car.imageUrl || car.images?.[0] || "",
    images: Array.isArray(car.images) ? car.images : [],
    pricingProfileId: car.pricingProfileId || "",
    branchIds: Array.isArray(car.branchIds) ? car.branchIds : [],
  };
}

function getCarDisplayImage(car) {
  return car?.image || car?.images?.[0] || car?.imageUrl || "/logo.png";
}

/* =========================================================
   CALENDAR
========================================================= */

function Calendar({
  value,
  minDate,
  bookedDates = [],
  rangeStart,
  rangeEnd,
  onSelect,
  onClose,
}) {
  const minimumDate = parseDate(minDate);
  const selectedDate = parseDate(value);

  const initialDate =
    selectedDate ||
    minimumDate ||
    new Date();

  const [viewDate, setViewDate] = useState(
    new Date(
      initialDate.getFullYear(),
      initialDate.getMonth(),
      1
    )
  );

  useEffect(() => {
    const selected = parseDate(value);
    const minimum = parseDate(minDate);
    const target = selected || minimum;

    if (!target) return;

    setViewDate(
      new Date(
        target.getFullYear(),
        target.getMonth(),
        1
      )
    );
  }, [value, minDate]);

  const minimumMonth = minimumDate
    ? new Date(
        minimumDate.getFullYear(),
        minimumDate.getMonth(),
        1
      )
    : null;

  const canGoPrevious =
    !minimumMonth ||
    viewDate.getTime() > minimumMonth.getTime();

  const goPreviousMonth = () => {
    if (!canGoPrevious) return;

    setViewDate(
      new Date(
        viewDate.getFullYear(),
        viewDate.getMonth() - 1,
        1
      )
    );
  };

  const goNextMonth = () => {
    setViewDate(
      new Date(
        viewDate.getFullYear(),
        viewDate.getMonth() + 1,
        1
      )
    );
  };

  const firstDay = new Date(
    viewDate.getFullYear(),
    viewDate.getMonth(),
    1
  );

  const firstWeekday = firstDay.getDay();

  const daysInMonth = new Date(
    viewDate.getFullYear(),
    viewDate.getMonth() + 1,
    0
  ).getDate();

  const calendarDays = [];

  for (let i = 0; i < firstWeekday; i++) {
    calendarDays.push(null);
  }

  for (let day = 1; day <= daysInMonth; day++) {
    calendarDays.push(
      new Date(
        viewDate.getFullYear(),
        viewDate.getMonth(),
        day
      )
    );
  }

  const minimumDateString = minimumDate
    ? getLocalDateString(minimumDate)
    : null;

  const handleDateClick = (date) => {
    if (!date) return;

    const dateString = getLocalDateString(date);

    if (
      minimumDateString &&
      dateString < minimumDateString
    ) {
      return;
    }

    if (bookedDates.includes(dateString)) {
      return;
    }

    onSelect(dateString);
  };

  return (
    <div
      className="rentocar-calendar"
      onMouseDown={(event) =>
        event.stopPropagation()
      }
      onClick={(event) =>
        event.stopPropagation()
      }
    >
      <div className="calendar-header">
        <button
          type="button"
          className="calendar-nav"
          onClick={goPreviousMonth}
          disabled={!canGoPrevious}
          aria-label="Previous month"
        >
          ←
        </button>

        <div className="calendar-month">
          <strong>
            {MONTH_NAMES[viewDate.getMonth()]}
          </strong>

          <span>{viewDate.getFullYear()}</span>
        </div>

        <button
          type="button"
          className="calendar-nav"
          onClick={goNextMonth}
          aria-label="Next month"
        >
          →
        </button>
      </div>

      <div className="calendar-weekdays">
        {WEEK_DAYS.map((day) => (
          <span key={day}>{day}</span>
        ))}
      </div>

      <div className="calendar-grid">
        {calendarDays.map((date, index) => {
          if (!date) {
            return (
              <span
                className="calendar-empty"
                key={`empty-${index}`}
              />
            );
          }

          const dateString =
            getLocalDateString(date);

          const isPast =
            minimumDateString &&
            dateString < minimumDateString;

          const isBooked =
            bookedDates.includes(dateString);

          const isSelected =
            value === dateString;

          const isRangeStart =
            rangeStart === dateString;

          const isRangeEnd =
            rangeEnd === dateString;

          const isInRange =
            rangeStart &&
            rangeEnd &&
            dateString > rangeStart &&
            dateString < rangeEnd;

          const classNames = [
            "calendar-day",
            isPast ? "past" : "",
            isBooked ? "booked" : "",
            isSelected ? "selected" : "",
            isRangeStart ? "range-start" : "",
            isRangeEnd ? "range-end" : "",
            isInRange ? "in-range" : "",
          ]
            .filter(Boolean)
            .join(" ");

          return (
            <button
              key={dateString}
              type="button"
              className={classNames}
              disabled={isPast || isBooked}
              onClick={() =>
                handleDateClick(date)
              }
            >
              <span>{date.getDate()}</span>

              {isBooked && (
                <small className="booked-cross">
                  ×
                </small>
              )}
            </button>
          );
        })}
      </div>

      <div className="calendar-footer">
        <div className="calendar-legend">
          <span>
            <i className="legend-dot available" />
            Select your dates
          </span>

          <span>
            <i className="legend-dot unavailable" />
            Live check on car selection
          </span>
        </div>

        <button
          type="button"
          className="calendar-close"
          onClick={onClose}
        >
          Done
        </button>
      </div>
    </div>
  );
}

/* =========================================================
   HOME
========================================================= */

export default function Home() {
  const navigate = useNavigate();

  const today = useMemo(
    () => getLocalDateString(),
    []
  );

  const [cars, setCars] = useState([]);
  const [vehiclesLoading, setVehiclesLoading] = useState(true);
  const [vehiclesError, setVehiclesError] = useState("");
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);

  // Pickup location is fixed to Pune only.
  const [pickupLocation, setPickupLocation] =
    useState("Pune, India");

  const [selectedCarType, setSelectedCarType] =
    useState("All Cars");

  const [pickupDate, setPickupDate] =
    useState(today);

  const [dropoffDate, setDropoffDate] =
    useState("");

  const [pickupTime, setPickupTime] = useState("10:00");
  const [dropoffTime, setDropoffTime] = useState("18:00");

  const [openCalendar, setOpenCalendar] =
    useState(null);

  const [searchMessage, setSearchMessage] =
    useState("");



  /* =======================================================
     SEO — keep social image in sync with the loaded inventory
  ======================================================= */
  useEffect(() => {
    document.title = SEO.title;
    document.documentElement.setAttribute("lang", SEO.lang);

    const canonicalUrl = `${window.location.origin}/`;
    setMetaTag("name", "description", SEO.description);
    setMetaTag("name", "keywords", SEO.keywords);
    setMetaTag("name", "author", SEO.author);
    setMetaTag("name", "publisher", SEO.publisher);
    setMetaTag("name", "robots", SEO.robots);
    setLinkTag("canonical", canonicalUrl);

    setMetaTag("property", "og:type", "website");
    setMetaTag("property", "og:site_name", "Rentocar");
    setMetaTag("property", "og:title", SEO.title);
    setMetaTag("property", "og:description", SEO.description);
    setMetaTag("property", "og:url", canonicalUrl);

    setMetaTag("name", "twitter:card", "summary_large_image");
    setMetaTag("name", "twitter:title", SEO.title);
    setMetaTag("name", "twitter:description", SEO.description);
  }, []);

  useEffect(() => {
    const socialImage = getCarDisplayImage(cars[0]);
    const absoluteImage = socialImage.startsWith("http")
      ? socialImage
      : `${window.location.origin}${socialImage}`;

    setMetaTag("property", "og:image", absoluteImage);
    setMetaTag("name", "twitter:image", absoluteImage);
  }, [cars]);

  /* =======================================================
     LOAD LIVE CARS
     fetchRentableVehicles must read the same tenant-scoped
     cars collection used by the Flutter app.
  ======================================================= */
  useEffect(() => {
    let mounted = true;

    const loadCars = async () => {
      setVehiclesLoading(true);
      setVehiclesError("");

      try {
        const result = await fetchRentableVehicles();

        if (!Array.isArray(result)) {
          throw new Error("The car service did not return a valid list.");
        }

        const normalizedCars = result
          .map(normalizeWebsiteCar)
          .filter(Boolean);

        if (mounted) {
          setCars(normalizedCars);
          setActive(0);
        }
      } catch (error) {
        console.error("[RentoCar] Failed to load cars:", error);

        if (mounted) {
          setCars([]);
          setVehiclesError(
            error?.message || "Cars could not be loaded. Please try again."
          );
        }
      } finally {
        if (mounted) setVehiclesLoading(false);
      }
    };

    loadCars();

    return () => {
      mounted = false;
    };
  }, []);

  const getCarImage = getCarDisplayImage;

  const carTypes = useMemo(
    () => [
      "All Cars",
      ...new Set(cars.map((car) => car.type).filter(Boolean)),
    ],
    [cars]
  );

  /* =======================================================
     AUTO CAR SLIDER
  ======================================================= */

  useEffect(() => {
    if (paused || cars.length < 2) return;
    const timer = setInterval(() => {
      setActive((previous) => (previous + 1) % cars.length);
    }, 4000);
    return () => clearInterval(timer);
  }, [paused, cars.length]);

  /* =======================================================
     CLOSE CALENDAR ON OUTSIDE CLICK
  ======================================================= */

  useEffect(() => {
    const closeCalendar = (event) => {
      if (
        !event.target.closest(
          ".date-picker-wrapper"
        )
      ) {
        setOpenCalendar(null);
      }
    };

    document.addEventListener(
      "mousedown",
      closeCalendar
    );

    return () => {
      document.removeEventListener(
        "mousedown",
        closeCalendar
      );
    };
  }, []);

  /* =======================================================
     CAROUSEL
  ======================================================= */

  const getPosition = (index) => {
    if (!cars.length) return 0;
    let difference = index - active;

    if (difference > cars.length / 2) {
      difference -= cars.length;
    }

    if (difference < -cars.length / 2) {
      difference += cars.length;
    }

    return difference;
  };

  const nextCar = () => {
    if (!cars.length) return;
    setActive(
      (previous) =>
        (previous + 1) % cars.length
    );
  };

  const previousCar = () => {
    if (!cars.length) return;
    setActive(
      (previous) =>
        (previous - 1 + cars.length) %
        cars.length
    );
  };

  // Availability is car-specific and is checked on the car list/details
  // screens using the exact selected pickup and return timestamps.

  /* =======================================================
     PICKUP
  ======================================================= */

  const handlePickupDateSelect = (
    selectedDate
  ) => {
    if (selectedDate < today) return;

    setPickupDate(selectedDate);

    if (
      dropoffDate &&
      dropoffDate <= selectedDate
    ) {
      setDropoffDate("");
    }

    setOpenCalendar(null);
    setSearchMessage("");
  };

  /* =======================================================
     DROPOFF
  ======================================================= */

  const handleDropoffDateSelect = (
    selectedDate
  ) => {
    if (!pickupDate) return;

    if (selectedDate < pickupDate) {
      setSearchMessage("Return date cannot be before pickup date.");
      return;
    }

    if (selectedDate === pickupDate && dropoffTime <= pickupTime) {
      setSearchMessage("For a same-day rental, return time must be after pickup time.");
      return;
    }

    setDropoffDate(selectedDate);
    setOpenCalendar(null);
    setSearchMessage("");
  };

  /* =======================================================
     CAR AVAILABILITY
  ======================================================= */

  /* =======================================================
     SEARCH
  ======================================================= */

  const handleSearch = () => {
    if (!pickupDate || !dropoffDate) {
      setSearchMessage("Please select both pickup and return dates.");
      return;
    }
    const pickup = new Date(`${pickupDate}T${pickupTime}:00`);
    const returned = new Date(`${dropoffDate}T${dropoffTime}:00`);
    if (Number.isNaN(pickup.getTime()) || Number.isNaN(returned.getTime()) || returned <= pickup) {
      setSearchMessage("Return date and time must be after pickup date and time.");
      return;
    }

    const params = new URLSearchParams();
    if (pickupLocation && pickupLocation !== "All") params.set("location", pickupLocation);
    if (selectedCarType && selectedCarType !== "All Cars") params.set("type", selectedCarType);
    params.set("pickupDate", pickupDate);
    params.set("pickupTime", pickupTime);
    params.set("returnDate", dropoffDate);
    params.set("returnTime", dropoffTime);
    navigate(`/cars?${params.toString()}`);
  };

  /* =======================================================
     CAR TYPE
  ======================================================= */

  const handleCarTypeChange = (value) => {
    setSelectedCarType(value);
    setSearchMessage("");

    const firstMatchingIndex =
      cars.findIndex(
        (car) =>
          value === "All Cars" ||
          car.type === value
      );

    if (firstMatchingIndex >= 0) {
      setActive(firstMatchingIndex);
    }
  };

  return (
    <main className="home-page">
      {/* =================================================
          HERO BAND (dark asphalt panel: hero copy + carousel)
      ================================================= */}

      <div className="hero-band">
        <div
          className="home-background-word"
          aria-hidden="true"
        >
          DRIVE
        </div>

        <section className="hero-top">
          <div className="hero-copy">
            <span className="hero-kicker">
              Self-drive car rentals in Pune
            </span>

            <h1>
              Find Your
              <br />
              <em>Perfect Ride</em>
            </h1>

            <p>
              Premium self-drive cars for every
              journey. Choose your car, pick your
              dates and hit the road.
            </p>

            <div className="hero-features">
              <div className="hero-feature">
                <span>✓</span>
                <strong>Safe & Secure</strong>
              </div>

              <div className="hero-feature">
                <span>₹</span>
                <strong>Best Pricing</strong>
              </div>

              <div className="hero-feature">
                <span>☎</span>
                <strong>24/7 Support</strong>
              </div>

              <div className="hero-feature">
                <span>★</span>
                <strong>Top Rated</strong>
              </div>
            </div>
          </div>
        </section>

        {/* =================================================
            CAROUSEL
        ================================================= */}

        <section
          className="car-carousel"
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
        >
          <div className="carousel-floor" />

          <div className="carousel-stage">
            {vehiclesLoading ? <p className="carousel-loading">Loading available vehicles…</p> : null}
            {!vehiclesLoading && !cars.length ? <p className="carousel-loading">{vehiclesError || "No vehicles are currently listed."}</p> : null}
            {cars.map((car, index) => {
              const position =
                getPosition(index);

              return (
                <article
                  key={car.id}
                  className={`carousel-card position-${position}`}
                >
                  <div className="carousel-image-wrap">
                    <img
                      src={getCarImage(car)}
                      alt={`${car.name} ${car.type} self-drive rental in Pune`}
                      className="carousel-image"
                      loading={
                        position === 0
                          ? "eager"
                          : "lazy"
                      }
                      onError={(event) => {
                        event.currentTarget.onerror = null;
                        event.currentTarget.src = "/logo.png";
                      }}
                    />

                    <div className="carousel-image-overlay" />
                  </div>

                  {position === 0 && (
                    <div className="carousel-card-info">
                      <span className="carousel-number">
                        {String(index + 1).padStart(
                          2,
                          "0"
                        )}{" "}
                        / {String(cars.length).padStart(2, "0")}
                      </span>

                      <h2>{car.name}</h2>

                      <p>{car.type}</p>

                      <div className="carousel-price">
                        <strong>
                          {`₹${Number(car.pricePerDay || 0).toLocaleString("en-IN")}`}
                        </strong>

                        <span>/ day</span>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>

          {cars.length > 1 && <button
            type="button"
            className="carousel-button carousel-button-prev"
            onClick={previousCar}
            aria-label="Previous car"
          >
            ←
          </button>}

          {cars.length > 1 && <button
            type="button"
            className="carousel-button carousel-button-next"
            onClick={nextCar}
            aria-label="Next car"
          >
            →
          </button>}

          {cars.length > 1 && <div className="carousel-dots">
            {cars.map((car, index) => (
              <button
                key={car.id}
                type="button"
                className={
                  index === active
                    ? "dot active"
                    : "dot"
                }
                onClick={() =>
                  setActive(index)
                }
                aria-label={`Show ${car.name}`}
              />
            ))}
          </div>}
        </section>
      </div>

      {/* =================================================
          SEARCH
      ================================================= */}

      <section className="search-section">
        <div className="search-box">
          <div className="search-heading">
            <strong>Plan your drive</strong>
          </div>

          {/* LOCATION — fixed to Pune only */}

          <div className="search-field location-field">
            <span className="field-label">
              Pick-up location
            </span>

            <div className="search-text">
              <span className="field-icon">
                ◎
              </span>

              <select
                value={pickupLocation}
                onChange={(event) =>
                  setPickupLocation(
                    event.target.value
                  )
                }
                disabled={locations.length <= 1}
                aria-label="Pick-up location"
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
          </div>

          {/* PICKUP */}

          <div className="search-field date-field">
            <span className="field-label">
              Pick-up date
            </span>

            <div className="date-picker-wrapper">
              <button
                type="button"
                className="date-picker-trigger"
                onClick={() =>
                  setOpenCalendar(
                    openCalendar === "pickup"
                      ? null
                      : "pickup"
                  )
                }
              >
                <span className="field-icon">
                  01
                </span>

                <span className="date-value">
                  <strong>
                    {formatDisplayDate(
                      pickupDate
                    )}
                  </strong>
                </span>
              </button>

              {openCalendar === "pickup" && (
                <Calendar
                  value={pickupDate}
                  minDate={today}
                  rangeStart={pickupDate}
                  rangeEnd={dropoffDate}
                  onSelect={
                    handlePickupDateSelect
                  }
                  onClose={() =>
                    setOpenCalendar(null)
                  }
                />
              )}
            </div>
          </div>

          <div className="date-arrow">
            →
          </div>

          {/* DROPOFF */}

          <div className="search-field date-field">
            <span className="field-label">
              Drop-off date
            </span>

            <div className="date-picker-wrapper">
              <button
                type="button"
                className="date-picker-trigger"
                onClick={() => {
                  if (!pickupDate) return;

                  setOpenCalendar(
                    openCalendar ===
                      "dropoff"
                      ? null
                      : "dropoff"
                  );
                }}
              >
                <span className="field-icon">
                  02
                </span>

                <span className="date-value">
                  <strong>
                    {dropoffDate
                      ? formatDisplayDate(
                          dropoffDate
                        )
                      : "Choose date"}
                  </strong>
                </span>
              </button>

              {openCalendar === "dropoff" && (
                <Calendar
                  value={dropoffDate}
                  minDate={
                    pickupDate || today
                  }
                  rangeStart={pickupDate}
                  rangeEnd={dropoffDate}
                  onSelect={
                    handleDropoffDateSelect
                  }
                  onClose={() =>
                    setOpenCalendar(null)
                  }
                />
              )}
            </div>
          </div>

          {/* PICKUP TIME */}
          <div className="search-field time-field">
            <span className="field-label">Pick-up time</span>
            <div className="search-text">
              <span className="field-icon">◷</span>
              <input aria-label="Pick-up time" type="time" value={pickupTime} onChange={(event) => {
                setPickupTime(event.target.value);
                setSearchMessage("");
              }} />
            </div>
          </div>

          {/* RETURN TIME */}
          <div className="search-field time-field">
            <span className="field-label">Return time</span>
            <div className="search-text">
              <span className="field-icon">◷</span>
              <input aria-label="Return time" type="time" value={dropoffTime} onChange={(event) => {
                setDropoffTime(event.target.value);
                setSearchMessage("");
              }} />
            </div>
          </div>

          {/* CAR TYPE */}

          <div className="search-field car-type-field">
            <span className="field-label">
              Car type
            </span>

            <div className="search-text">
              <span className="field-icon">
                ◇
              </span>

              <select
                value={selectedCarType}
                onChange={(event) =>
                  handleCarTypeChange(
                    event.target.value
                  )
                }
                aria-label="Car type"
              >
                {carTypes.map((type) => (
                  <option
                    key={type}
                    value={type}
                  >
                    {type}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* SEARCH BUTTON */}

          <button
            type="button"
            className="search-button"
            onClick={handleSearch}
          >
            <span>Search cars</span>
          </button>
        </div>

        {searchMessage && (
          <div className="search-message">
            {searchMessage}
          </div>
        )}
      </section>
    </main>
  );
}
