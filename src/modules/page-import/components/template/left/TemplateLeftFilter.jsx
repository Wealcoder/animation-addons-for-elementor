import { __ } from "@wordpress/i18n";
import {
  RiFileTextLine,
  RiGift2Line,
  RiHeartLine,
  RiLayoutLine,
  RiStackLine,
  RiVipCrown2Line,
} from "react-icons/ri";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "C/components/ui/accordion";
import { ScrollArea } from "C/components/ui/scroll-area";
import { ToggleGroup, ToggleGroupItem } from "C/components/ui/toggle-group";
import { useEffect, useState } from "react";

const TemplateLeftFilter = ({
  types,
  setTypes,
  license,
  setLicense,
  builder,
  setBuilder,
  selectedCategory,
  setSelectedCategory,
  setPageNum,
}) => {
  const [allCategory, setAllCategory] = useState([]);

  useEffect(() => {
    fetch(
      `${WCF_ADDONS_ADMIN?.st_template_domain}wp-json/wp/v2/starter-page-type?per_page=30&page=1`,
    )
      .then((response) => response.json())
      .then((data) => {
        setAllCategory(data);
      });
  }, []);

  return (
    <div className="px-5 py-6 flex flex-col justify-between gap-5 h-full pr-0 rtl:pr-5">
      <div>
        <div className="flex gap-2 items-center pb-5">
          <RiFileTextLine size={20} className="text-icon-secondary" />
          <h3 className="font-medium">{__( "Filter Settings", "animation-addons-for-elementor" )}</h3>
        </div>
        <ScrollArea
          className="h-[calc(100vh-180px)]"
          viewportClassName="pr-4"
          // className="h-[calc(100vh-180px)] w-full rounded-md border"
        >
          <div>
            <Accordion
              type="multiple"
              defaultValue={["types", "license", "builder", "categories"]}
              className="w-full"
            >
              <AccordionItem value="types" className="border-b-0 border-t">
                <AccordionTrigger className="pt-5 pb-5 data-[state=open]:pb-2">
                  {__( "Types", "animation-addons-for-elementor" )}
                </AccordionTrigger>
                <AccordionContent className="pb-5">
                  <ToggleGroup
                    type="multiple"
                    className="justify-start flex-wrap gap-2"
                    value={types}
                    onValueChange={(value) => {
                      setTypes(value);
                      setPageNum(1);
                    }}
                  >
                    <ToggleGroupItem
                      value="wishlist"
                      variant="outline"
                      className="ps-2"
                      aria-label={__( "Toggle wish list", "animation-addons-for-elementor" )}
                    >
                      <RiHeartLine size={18} className="text-icon" />{" "}
                      {/* <RiShoppingBasketLine size={18} className="text-icon" />{" "} */}
                      {__( "Wishlist", "animation-addons-for-elementor" )}
                    </ToggleGroupItem>
                    {/* <ToggleGroupItem
                      value="favorites"
                      variant="outline"
                      className="ps-2"
                      aria-label="Toggle favorites"
                    >
                      <RiHeartLine size={18} className="text-icon" /> Favorites
                    </ToggleGroupItem> */}
                  </ToggleGroup>
                </AccordionContent>
              </AccordionItem>
              <AccordionItem value="license" className="border-b-0 border-t">
                <AccordionTrigger className="pt-5 pb-5 data-[state=open]:pb-2">
                  {__( "License", "animation-addons-for-elementor" )}
                </AccordionTrigger>
                <AccordionContent className="pb-5">
                  <ToggleGroup
                    type="single"
                    className="justify-start flex-wrap gap-2"
                    value={license}
                    onValueChange={(value) => {
                      setLicense(value);
                      setPageNum(1);
                    }}
                  >
                    <ToggleGroupItem
                      value="pro"
                      variant="outline"
                      className="ps-2"
                      aria-label={__( "Toggle pro", "animation-addons-for-elementor" )}
                    >
                      <RiVipCrown2Line size={18} className="text-icon" /> Pro
                    </ToggleGroupItem>
                    <ToggleGroupItem
                      value="free"
                      variant="outline"
                      className="ps-2"
                      aria-label={__( "Toggle free", "animation-addons-for-elementor" )}
                    >
                      <RiGift2Line size={18} className="text-icon" /> {__( "Free", "animation-addons-for-elementor" )}
                    </ToggleGroupItem>
                  </ToggleGroup>
                </AccordionContent>
              </AccordionItem>
              <AccordionItem value="builder" className="border-b-0 border-t">
                <AccordionTrigger className="pt-5 pb-5 data-[state=open]:pb-2">
                  {__( "Elementor Version", "animation-addons-for-elementor" )}
                </AccordionTrigger>
                <AccordionContent className="pb-5">
                  {/* Single-select, and empty means every page: the server's
                      `?builder=` filter is only sent for v3 / v4. */}
                  <ToggleGroup
                    type="single"
                    className="justify-start flex-wrap gap-2"
                    value={builder}
                    onValueChange={(value) => {
                      setBuilder(value);
                      setPageNum(1);
                    }}
                    data-aae-builder-filter
                  >
                    <ToggleGroupItem
                      value="v3"
                      variant="outline"
                      className="ps-2"
                      aria-label={__( "Toggle Elementor V3", "animation-addons-for-elementor" )}
                    >
                      <RiLayoutLine size={18} className="text-icon" /> V3
                    </ToggleGroupItem>
                    <ToggleGroupItem
                      value="v4"
                      variant="outline"
                      className="ps-2"
                      aria-label={__( "Toggle Elementor V4", "animation-addons-for-elementor" )}
                    >
                      <RiStackLine size={18} className="text-icon" /> V4
                    </ToggleGroupItem>
                  </ToggleGroup>
                </AccordionContent>
              </AccordionItem>
              <AccordionItem value="categories" className="border-b-0 border-t">
                <AccordionTrigger className="pt-5 pb-5 data-[state=open]:pb-2">
                  {__( "Categories", "animation-addons-for-elementor" )}
                </AccordionTrigger>
                <AccordionContent className="pb-5">
                  <ToggleGroup
                    type="multiple"
                    className="justify-start flex-wrap gap-1.5"
                    value={selectedCategory}
                    onValueChange={(value) => {
                      setSelectedCategory(value);
                      setPageNum(1);
                    }}
                  >
                    {allCategory?.map((category, i) => (
                      <ToggleGroupItem
                        key={`${category?.slug}-${i}`}
                        value={category?.id}
                        variant="outline"
                        aria-label={__( "Toggle category", "animation-addons-for-elementor" )}
                      >
                        {category?.name}
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                </AccordionContent>
              </AccordionItem>
            </Accordion>
          </div>
        </ScrollArea>
      </div>
    </div>
  );
};

export default TemplateLeftFilter;
