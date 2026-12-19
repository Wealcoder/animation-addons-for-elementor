import {
  NavigationMenu,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  navigationMenuTriggerStyle,
} from "@/components/ui/navigation-menu";
import { MainNavData } from "@/config/nav/main-nav";
import { useTNavigation } from "@/hooks/app.hooks";
import { cn } from "@/lib/utils";
import { useEffect, useState } from "react";
import { __ } from "@wordpress/i18n";
import { Badge } from "@/components/ui/badge";

const MainNav = () => {
  const [currentPath, setCurrentPath] = useState("");
  // `visible: false` entries are filtered out entirely rather than hidden with
  // a class the way the role check below does it — a menu item withheld because
  // of what this site uses should not sit in the DOM for a stylesheet to bring
  // back. Items with no `visible` key are always shown.
  const navItems = MainNavData.filter((item) => item.visible !== false);
  const role = WCF_ADDONS_ADMIN.user_role;

  const { setTabKey } = useTNavigation();

  const urlParams = new URLSearchParams(window.location.search);

  useEffect(() => {
    const tabValue = urlParams.get("tab");
    if (tabValue) {
      setCurrentPath(tabValue);
    } else {
      setCurrentPath("dashboard");
    }
  }, [urlParams]);

  if (!(navItems && navItems.length)) return;

  const changeRoute = (value) => {
    const url = new URL(window.location.href);
    const pageQuery = url.searchParams.get("page");

    url.search = "";
    url.hash = "";
    url.search = `page=${pageQuery}`;

    url.searchParams.set("tab", value);
    window.history.replaceState({}, "", url);
    setTabKey(value);
    setCurrentPath(value);
  };

  const changeExternalRoute = (value) => {
    const url = new URL(window.location.href);
    const pageQuery = url.searchParams.get("page");

    url.search = "";
    url.hash = "";
    url.search = `page=${pageQuery}`;

    url.searchParams.set("tab", value);
    return url;
  };

  function hasCommonElement(array1, array2) {
    return array1?.some((item) => array2.includes(item));
  }

  return (
    <NavigationMenu>
      <NavigationMenuList className="rtl:flex-row-reverse">
        {navItems.map((item) => (
          <NavigationMenuItem key={item.path}>
            {item.targetBlank ? (
              <NavigationMenuLink
                asChild
                active={currentPath === item.path.split("/").pop()}
                className={cn(
                  hasCommonElement(item?.role, role) ? "" : "hidden",
                )}
              >
                <a
                  href={changeExternalRoute(item.path)}
                  target="_blank"
                  className={cn(
                    navigationMenuTriggerStyle(),
                    "rounded-lg gap-2 text-base text-text-secondary",
                  )}
                >
                  {item.name}
                  <span className="group-data-[active]/item:text-text-hover flex">
                    {item.icon}
                  </span>
                </a>
              </NavigationMenuLink>
            ) : item.locked ? (
              // Listed but not openable (e.g. AI Configuration without Pro).
              <div
                aria-disabled="true"
                title={__("Available with Animation Addons Pro", "animation-addons-for-elementor")}
                className={cn(
                  navigationMenuTriggerStyle(),
                  "rounded-lg gap-2 text-base text-text-secondary opacity-60 cursor-not-allowed hover:bg-transparent",
                  hasCommonElement(item?.role, role) ? "" : "hidden",
                )}
              >
                <span className="flex">{item.icon}</span>
                {item.name}
                <Badge variant="pro">{__("PRO", "animation-addons-for-elementor")}</Badge>
              </div>
            ) : (
              <NavigationMenuLink
                asChild
                active={currentPath === item.path.split("/").pop()}
                className={cn(
                  hasCommonElement(item?.role, role) ? "" : "hidden",
                )}
              >
                <div
                  className={cn(
                    navigationMenuTriggerStyle(),
                    "rounded-lg gap-2 text-base text-text-secondary",
                  )}
                  onClick={() => changeRoute(item.path)}
                >
                  <span className="group-data-[active]/item:text-text-hover flex">
                    {item.icon}
                  </span>
                  {item.name}
                </div>
              </NavigationMenuLink>
            )}
          </NavigationMenuItem>
        ))}
      </NavigationMenuList>
    </NavigationMenu>
  );
};

export default MainNav;
