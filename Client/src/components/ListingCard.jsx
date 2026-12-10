import { Link } from "react-router-dom";
import { formatPrice } from "../utils";
import HeartButton from "./HeartButton";
import ImageWithFallback from "./ImageWithFallback";

const formatDistance = (m) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`);

export default function ListingCard({ listing }) {
  const hasDistance = listing.distanceM != null;
  return (
    <div className="relative">
      <Link to={`/listings/${listing._id}`} className="block overflow-hidden rounded-2xl bg-white shadow-sm transition hover:shadow-md">
        <div className="relative">
          <ImageWithFallback
            src={listing.image?.url}
            alt={listing.title}
            className="h-48 w-full object-cover"
            width={600}
          />
          {hasDistance && (
            <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-xs font-semibold text-gray-900 shadow">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5 text-brand" aria-hidden="true">
                <path d="M12 21s-7-6.2-7-11.5a7 7 0 1 1 14 0C19 14.8 12 21 12 21z" />
                <circle cx="12" cy="9.5" r="2.5" />
              </svg>
              {formatDistance(listing.distanceM)} away
            </span>
          )}
        </div>
        <div className="p-3">
          <div className="flex items-start justify-between gap-2">
            <h3 className="truncate font-semibold">{listing.title}</h3>
            {listing.reviewCount > 0 && <span className="shrink-0 text-sm">★ {listing.avgRating}</span>}
          </div>
          <p className="truncate text-sm text-gray-500">{listing.location}, {listing.country}</p>
          <p className="mt-1 text-sm"><b>{formatPrice(listing.price)}</b> / night</p>
        </div>
      </Link>
      <HeartButton listingId={listing._id} />
    </div>
  );
}