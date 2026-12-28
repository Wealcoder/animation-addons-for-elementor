import * as React from "react";
import { __ } from "@wordpress/i18n";
import { DotsHorizontalIcon } from "@radix-ui/react-icons";

import { cn } from "C/lib/utils";
import { buttonVariants } from "C/components/ui/button";
import { RiArrowLeftSLine, RiArrowRightSLine } from "react-icons/ri";

const Pagination = ({ className, ...props }) => (
  <nav
    role="navigation"
    aria-label={__( "pagination", "animation-addons-for-elementor" )}
    className={cn("mx-auto flex w-full justify-center", className)}
    {...props}
  />
);
Pagination.displayName = "Pagination";

const PaginationContent = React.forwardRef(({ className, ...props }, ref) => (
  <ul
    ref={ref}
    className={cn("flex flex-row items-center gap-1", className)}
    {...props}
  />
));
PaginationContent.displayName = "PaginationContent";

const PaginationItem = React.forwardRef(({ className, ...props }, ref) => (
  <li ref={ref} className={cn("list-none", className)} {...props} />
));
PaginationItem.displayName = "PaginationItem";

const PaginationLink = ({ className, isActive, size = "icon", ...props }) => (
  <a
    aria-current={isActive ? "page" : undefined}
    className={cn(
      buttonVariants({
        variant: isActive ? "pgActive" : "secondary",
        size,
      }),
      className
    )}
    {...props}
  />
);
PaginationLink.displayName = "PaginationLink";

const PaginationPrevious = ({ className, ...props }) => (
  <PaginationLink
    aria-label={__( "Go to previous page", "animation-addons-for-elementor" )}
    size="default"
    className={cn("gap-1 pl-2.5", className)}
    {...props}
  >
    <RiArrowLeftSLine className="h-5 w-5" />
  </PaginationLink>
);
PaginationPrevious.displayName = "PaginationPrevious";

const PaginationNext = ({ className, ...props }) => (
  <PaginationLink
    aria-label={__( "Go to next page", "animation-addons-for-elementor" )}
    size="default"
    className={cn("gap-1 pr-2.5", className)}
    {...props}
  >
    <RiArrowRightSLine className="h-5 w-5" />
  </PaginationLink>
);
PaginationNext.displayName = "PaginationNext";

const PaginationEllipsis = ({ className, ...props }) => (
  <span
    aria-hidden
    className={cn("flex h-9 w-9 items-center justify-center", className)}
    {...props}
  >
    <DotsHorizontalIcon className="h-4 w-4" />
    <span className="sr-only">{__( "More pages", "animation-addons-for-elementor" )}</span>
  </span>
);
PaginationEllipsis.displayName = "PaginationEllipsis";

export {
  Pagination,
  PaginationContent,
  PaginationLink,
  PaginationItem,
  PaginationPrevious,
  PaginationNext,
  PaginationEllipsis,
};
