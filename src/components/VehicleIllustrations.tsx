import type { TransportType } from '../types/travel.ts';

interface IllustrationProps {
  className?: string;
}

export function BusIllustration({ className = 'w-24 h-16' }: IllustrationProps) {
  return (
    <svg
      viewBox="0 0 140 84"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Ground shadow */}
      <ellipse cx="70" cy="74" rx="56" ry="4.5" fill="#0F2942" fillOpacity="0.14" />
      {/* Coach body */}
      <rect x="12" y="18" width="114" height="44" rx="10" fill="#0F2942" />
      {/* Sky blue upper roof accent */}
      <path d="M22 18H116C121.523 18 126 22.4772 126 28V30H12V28C12 22.4772 16.4772 18 22 18Z" fill="#1D4ED8" />
      {/* Saffron express stripe */}
      <path d="M12 48H126V53H12V48Z" fill="#EA580C" />
      {/* Panoramic windows */}
      <rect x="18" y="25" width="20" height="17" rx="3" fill="#BAE6FD" />
      <rect x="42" y="25" width="20" height="17" rx="3" fill="#BAE6FD" />
      <rect x="66" y="25" width="20" height="17" rx="3" fill="#BAE6FD" />
      <rect x="90" y="25" width="16" height="17" rx="3" fill="#BAE6FD" />
      {/* Front windshield */}
      <path d="M110 24H120C122.761 24 125 26.2386 125 29V44H110V24Z" fill="#7DD3FC" />
      {/* Headlight */}
      <rect x="121" y="53" width="5" height="4" rx="1.5" fill="#FDE047" />
      {/* Destination LED strip */}
      <rect x="108" y="20" width="12" height="2.5" rx="1" fill="#F97316" />
      {/* Wheels */}
      <circle cx="36" cy="63" r="9.5" fill="#0F172A" />
      <circle cx="36" cy="63" r="4.5" fill="#E2E8F0" />
      <circle cx="102" cy="63" r="9.5" fill="#0F172A" />
      <circle cx="102" cy="63" r="4.5" fill="#E2E8F0" />
    </svg>
  );
}

export function CarIllustration({ className = 'w-24 h-16' }: IllustrationProps) {
  return (
    <svg
      viewBox="0 0 140 84"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Ground shadow */}
      <ellipse cx="70" cy="73" rx="52" ry="4.5" fill="#0F2942" fillOpacity="0.14" />
      {/* Lower body */}
      <path
        d="M16 47C16 42.5817 19.5817 39 24 39H114C120.627 39 126 44.3726 126 51V57C126 59.7614 123.761 62 121 62H21C18.2386 62 16 59.7614 16 57V47Z"
        fill="#1D4ED8"
      />
      {/* Cabin roof */}
      <path
        d="M36 39L48 23C49.8 20.7 52.6 19.5 55.5 19.5H88.5C91.9 19.5 95.1 21.1 97.1 23.8L108 39H36Z"
        fill="#0F2942"
      />
      {/* Windows */}
      <path d="M42 37L51 24.5H68V37H42Z" fill="#BAE6FD" />
      <path d="M72 24.5H87.5C89.5 24.5 91.4 25.4 92.6 27L100 37H72V24.5Z" fill="#7DD3FC" />
      {/* Saffron side accent line */}
      <rect x="22" y="48" width="96" height="3.5" rx="1.75" fill="#EA580C" />
      {/* Headlight & Taillight */}
      <rect x="120" y="46" width="6" height="4.5" rx="1.5" fill="#FEF08A" />
      <rect x="16" y="46" width="4.5" height="5" rx="1.5" fill="#FB923C" />
      {/* Wheels */}
      <circle cx="40" cy="62" r="9.5" fill="#0F172A" />
      <circle cx="40" cy="62" r="4.5" fill="#E2E8F0" />
      <circle cx="102" cy="62" r="9.5" fill="#0F172A" />
      <circle cx="102" cy="62" r="4.5" fill="#E2E8F0" />
    </svg>
  );
}

export function AutoIllustration({ className = 'w-24 h-16' }: IllustrationProps) {
  return (
    <svg
      viewBox="0 0 140 84"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Ground shadow */}
      <ellipse cx="70" cy="73" rx="44" ry="4.5" fill="#0F2942" fillOpacity="0.14" />
      {/* Canopy top */}
      <path
        d="M32 34C32 23.5066 40.5066 15 51 15H84C95.0457 15 104 23.9543 104 35V38H32V34Z"
        fill="#0F2942"
      />
      {/* Side body & saffron-gold lower panel */}
      <path
        d="M28 38H105C110.523 38 115 42.4772 115 48V58C115 60.2091 113.209 62 111 62H32C29.7909 62 28 60.2091 28 58V38Z"
        fill="#EA580C"
      />
      {/* Yellow/white mid band */}
      <rect x="28" y="45" width="87" height="5" fill="#FBBF24" />
      {/* Windshield frame */}
      <path d="M84 20H92C96.9706 20 101 24.0294 101 29V38H84V20Z" fill="#BAE6FD" />
      {/* Passenger open cabin */}
      <rect x="38" y="21" width="38" height="17" rx="3" fill="#E0F2FE" />
      {/* Handlebar / front fender */}
      <path d="M98 46H111C114.314 46 117 48.6863 117 52V56H98V46Z" fill="#1D4ED8" />
      {/* Headlight */}
      <circle cx="115" cy="49" r="3.2" fill="#FEF08A" />
      {/* Wheels */}
      <circle cx="44" cy="63" r="8.5" fill="#0F172A" />
      <circle cx="44" cy="63" r="4" fill="#E2E8F0" />
      <circle cx="101" cy="63" r="8.5" fill="#0F172A" />
      <circle cx="101" cy="63" r="4" fill="#E2E8F0" />
    </svg>
  );
}

export function TransportIllustration({
  type,
  className,
}: {
  type: TransportType;
  className?: string;
}) {
  if (type === 'bus') return <BusIllustration className={className} />;
  if (type === 'car') return <CarIllustration className={className} />;
  return <AutoIllustration className={className} />;
}

export function LoadingRoadSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3" aria-busy="true" aria-label="Loading vehicles">
      {Array.from({ length: count }, (_, idx) => (
        <div
          key={idx}
          className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs"
        >
          <div className="aspect-[4/3] w-full bg-slate-100 skeleton-shimmer flex items-center justify-center">
            <div className="h-10 w-24 rounded-lg bg-slate-200/80" />
          </div>
          <div className="space-y-3 p-5">
            <div className="h-3 w-28 rounded bg-slate-200 skeleton-shimmer" />
            <div className="h-5 w-3/4 rounded bg-slate-200 skeleton-shimmer" />
            <div className="h-4 w-2/3 rounded bg-slate-100 skeleton-shimmer" />
            <div className="flex items-center justify-between border-t border-slate-100 pt-4">
              <div className="h-6 w-20 rounded bg-slate-200 skeleton-shimmer" />
              <div className="h-9 w-24 rounded-lg bg-orange-100 skeleton-shimmer" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
