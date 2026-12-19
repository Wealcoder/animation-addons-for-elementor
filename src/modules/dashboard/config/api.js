// Set an endpoint here once its REST API exists; leave it null to keep
// using the static fallback data from src/modules/dashboard/config/data/*.
//
// `blogs` stays null on purpose: opening the dashboard must not contact another
// site by itself. The card shows the posts bundled in latestBlogList.js, and its
// "View all" link opens the blog.
export const API_ENDPOINTS = {
  tutorials: null,
  documentation: null,
  whatsNew: null,
  blogs: null,
};
