import { __ } from "@wordpress/i18n";
import { Checkbox } from "../ui/checkbox";
import { Label } from "../ui/label";
import TextAreaDesc from "../common/TextAreaDesc";
import { useEffect, useState } from "react";

const items = [
  {
    id: "wcf-title",
    label: __("Title", "animation-addons-for-elementor"),
    value: "title",
  },
  {
    id: "wcf-author",
    label: __("Author", "animation-addons-for-elementor"),
    value: "author",
  },
  {
    id: "wcf-comments",
    label: __("Comments", "animation-addons-for-elementor"),
    value: "comments",
  },
  {
    id: "wcf-trackbacks",
    label: __("Trackbacks", "animation-addons-for-elementor"),
    value: "trackbacks",
  },
  {
    id: "wcf-editor",
    label: __("Editor", "animation-addons-for-elementor"),
    value: "editor",
  },
  {
    id: "wcf-excerpt",
    label: __("Excerpt", "animation-addons-for-elementor"),
    value: "excerpt",
  },
  {
    id: "wcf-revisions",
    label: __("Revisions", "animation-addons-for-elementor"),
    value: "revisions",
  },
  {
    id: "wcf-page-attributes",
    label: __("Page Attributes", "animation-addons-for-elementor"),
    value: "page-attributes",
  },
  {
    id: "wcf-featured-image",
    label: __("Featured Image", "animation-addons-for-elementor"),
    value: "thumbnail",
  },
  {
    id: "wcf-custom-fields",
    label: __("Custom Fields", "animation-addons-for-elementor"),
    value: "custom-fields",
  },
  {
    id: "wcf-post-formats",
    label: __("Post Formats", "animation-addons-for-elementor"),
    value: "post-formats",
  },
];

const AdvanceGeneralPostType = ({ postTypeData, setPostTypeData }) => {
  const [selectedItems, setSelectedItems] = useState(
    postTypeData.supports ?? ["title", "editor", "excerpt", "thumbnail"]
  );

  const handleChange = (value) => {
    setSelectedItems((prevSelected) =>
      prevSelected.includes(value)
        ? prevSelected.filter((item) => item !== value)
        : [...prevSelected, value]
    );
  };

  useEffect(() => {
    setPostTypeData((prev) => ({
      ...prev,
      supports: selectedItems,
    }));
  }, [selectedItems]);

  const updatePostTypeData = (value, pKey) => {
    setPostTypeData((prev) => ({
      ...prev,
      [pKey]: value,
    }));
  };

  return (
    <div>
      <div className="py-8">
        <div className="mb-4">
          <h3 className="text-base">{__("Supports", "animation-addons-for-elementor")}</h3>
          <p className="text-xs mt-1">
            {__("Enable various features in the content editor.", "animation-addons-for-elementor")}
          </p>
        </div>
        <div className="grid grid-cols-5 gap-y-2 gap-x-6">
          {items.map((item) => (
            <div
              key={item.id}
              className="group flex flex-row items-center space-x-2"
            >
              <Checkbox
                id={item.id}
                checked={selectedItems.includes(item.value)}
                onCheckedChange={() => handleChange(item.value)}
              />
              <Label htmlFor={item.id} className="text-sm font-normal flex-1">
                {item.label}
              </Label>
            </div>
          ))}
          {/* <div className="flex flex-row items-center space-x-2">
            <Checkbox />
            <Input className="text-sm font-normal h-6 w-[60%] rounded-none border-0 border-b border-solid border-border focus-visible:ring-0 shadow-none px-0" />
          </div>
          <div>
            <Button variant="link" className="h-6 text-xs px-1">
              <Plus size={14} className="mr-1" /> Add Custom
            </Button>
          </div> */}
        </div>
      </div>
      <div className="py-8 border-t">
        <TextAreaDesc
          uniqId={"wcf-cpt-advanceConfig-description"}
          label={__("Description", "animation-addons-for-elementor")}
          placeholder={__("Enter Description", "animation-addons-for-elementor")}
          value={postTypeData.description}
          valueChange={updatePostTypeData}
          changeableValueName="description"
        />
      </div>
    </div>
  );
};

export default AdvanceGeneralPostType;
