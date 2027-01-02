import { cn } from "~/utils";

type Props = {
   count: number | undefined;
   className: string;
};

export const UnreadBadge = ({ count, className }: Props) => {
   if (!count) {
      return null;
   }
   return (
      <span
         className={cn(
            "inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1.5 text-xs font-semibold text-white",
            className
         )}
      >
         {count > 99 ? "99+" : count}
         <span className="sr-only"> uleste meldinger</span>
      </span>
   );
};
