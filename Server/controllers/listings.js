const Listing = require("../models/Listing");
const Review = require("../models/Review");
const Booking = require("../models/Booking");
const User = require("../models/User");
const ExpressError = require("../utils/ExpressError");
const geocode = require("../utils/geocode");
const escapeRegex = require("../utils/escapeRegex");
const deleteListing = require("../utils/deleteListing");
const { cloudinary } = require("../config/cloudinary");

const DEFAULT_IMAGE = {
  url: "https://images.unsplash.com/photo-1506744038136-46273834b3fb",
  filename: "default-image",
};

const SORTS = {
  newest: { createdAt: -1 },
  price_asc: { price: 1 },
  price_desc: { price: -1 },
  rating: { avgRating: -1, reviewCount: -1 },
};

module.exports.index = async (req, res) => {
  const { category, minPrice, maxPrice } = req.query;
  const sortKey = typeof req.query.sort === "string" ? req.query.sort : "";
  const search = typeof req.query.search === "string" ? req.query.search : "";

  const page = Math.max(parseInt(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(parseInt(req.query.limit) || 12, 1), 24);

  const filter = {};
  if (search && search.trim()) {
    const rx = new RegExp(escapeRegex(search.trim()), "i");
    filter.$or = [{ title: rx }, { location: rx }, { country: rx }, { description: rx }];
  }
  if (typeof category === "string" && category) filter.category = category;

  const min = Number(minPrice);
  const max = Number(maxPrice);
  if ((minPrice && !Number.isNaN(min)) || (maxPrice && !Number.isNaN(max))) {
    filter.price = {};
    if (minPrice && !Number.isNaN(min)) filter.price.$gte = min;
    if (maxPrice && !Number.isNaN(max)) filter.price.$lte = max;
  }

  // "Near me": ?lat=..&lng=..  (+ optional &radius=<km>). Browser ki live location se aata hai.
  // radius NAHI diya  -> koi distance limit nahi, jo bhi paas hai sab dikhega (nearest pehle)
  // radius diya       -> sirf utne km ke andar ki stays
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  const hasNear =
    req.query.lat !== undefined && req.query.lng !== undefined &&
    Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

  if (hasNear) {
    const rawRadius = Number(req.query.radius);
    const radiusKm = Number.isFinite(rawRadius) && rawRadius > 0 ? Math.min(Math.max(rawRadius, 1), 500) : null;

    const geoNear = {
      near: { type: "Point", coordinates: [lng, lat] },
      distanceField: "distanceM", // meter me; nearest pehle
      spherical: true,
      query: filter,
    };
    if (radiusKm) geoNear.maxDistance = radiusKm * 1000;

    // $geoNear hamesha pehla stage hota hai
    const stages = [{ $geoNear: geoNear }];
    if (SORTS[sortKey]) stages.push({ $sort: SORTS[sortKey] }); // user ne alag sort chuna ho to
    stages.push({ $skip: (page - 1) * limit }, { $limit: limit });

    const countFilter = radiusKm
      ? { ...filter, geometry: { $geoWithin: { $centerSphere: [[lng, lat], radiusKm / 6378.1] } } }
      : filter; // radius nahi -> total = filter se match hui saari listings
    const [listings, total] = await Promise.all([
      Listing.aggregate(stages),
      Listing.countDocuments(countFilter),
    ]);
    return res.json({ listings, page, total, totalPages: Math.ceil(total / limit), near: { radiusKm } });
  }

  const [listings, total] = await Promise.all([
    Listing.find(filter).sort(SORTS[sortKey] || SORTS.newest).skip((page - 1) * limit).limit(limit),
    Listing.countDocuments(filter),
  ]);
  res.json({ listings, page, total, totalPages: Math.ceil(total / limit) });
};

// Host ki apni saari listings (dashboard ke liye)
module.exports.mine = async (req, res) => {
  const listings = await Listing.find({ owner: req.user._id }).sort("-createdAt");
  res.json({ listings });
};

module.exports.show = async (req, res) => {
  const listing = await Listing.findById(req.params.id).populate("owner", "username"); // phone/email expose nahi
  if (!listing) throw new ExpressError(404, "Listing not found");
  const reviews = await Review.find({ listing: listing._id }).populate("author", "username").sort("-createdAt");
  res.json({ listing, reviews });
};

module.exports.create = async (req, res) => {
  // Guest ko booking ke baad host ka number dikhta hai; bina phone ke host ki listing nahi banegi
  if (!req.user.phone) throw new ExpressError(400, "Please add your mobile number in Profile before creating a listing");
  const { location, country } = req.body;
  const coordinates = await geocode(location, country);
  const image = req.file ? { url: req.file.path, filename: req.file.filename } : DEFAULT_IMAGE;

  const listing = await Listing.create({
    ...req.body,
    image,
    owner: req.user._id,
    geometry: { type: "Point", coordinates },
  });
  res.status(201).json({ listing });
};

module.exports.destroy = async (req, res) => {
  await deleteListing(req.listing);
  res.json({ message: "Listing deleted" });
};
module.exports.update = async (req, res) => {
  const listing = req.listing;

  // Confirmed upcoming booking hai to edit mat allow karo
  const activeBooking = await Booking.exists({
    listing: listing._id,
    status: "confirmed",
    checkOut: { $gt: new Date() },
  });
  if (activeBooking) {
    throw new ExpressError(
      409,
      "Cannot update: this listing has upcoming confirmed bookings"
    );
  }

  const { location, country } = req.body;

  if (location !== listing.location || country !== listing.country) {
    listing.geometry = {
      type: "Point",
      coordinates: await geocode(location, country),
    };
  }
  if (req.file) {
    if (
      listing.image &&
      listing.image.filename &&
      listing.image.filename !== "default-image"
    ) {
      await cloudinary.uploader.destroy(listing.image.filename).catch(() => {});
    }
    listing.image = { url: req.file.path, filename: req.file.filename };
  }
  Object.assign(listing, req.body);
  await listing.save();
  res.json({ listing });
};