import { __ } from "@wordpress/i18n";
import { RiPlayFill } from "react-icons/ri";
import { youtubeWatchUrl } from "@/lib/youtube";
import VideoThumbnail from "../../../../../public/images/youtube_thumbnail.jpg";

/**
 * The 40% half of the top row: a tile beside the hero that opens the video on
 * YouTube in a new tab (no player inside wp-admin).
 *
 * The play badge is kept on top of the thumbnail — the artwork carries no play
 * affordance of its own, so without it the tile reads as a static banner.
 */
const VideoBanner = ({
  thumbnail = VideoThumbnail,
  videoUrl = "https://youtu.be/tRbvgq2gJF4",
  title = __(
    "Create Stunning Animated Website",
    "animation-addons-for-elementor",
  ),
}) => {
  return (
    <>
      <a
        href={youtubeWatchUrl(videoUrl)}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={title}
        className="group relative block h-full min-h-[220px] cursor-pointer overflow-hidden rounded-[10px]"
      >
        <img
          src={thumbnail}
          className="w-full h-full object-cover rounded-[10px]"
          alt={title}
        />
        <span
          aria-hidden="true"
          className="absolute inset-0 flex items-center justify-center"
        >
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-brand text-white shadow-pro transition-transform group-hover:scale-110">
            <RiPlayFill size={24} className="ms-0.5 rtl:rotate-180" />
          </span>
        </span>
      </a>
    </>
  );
};

export default VideoBanner;
