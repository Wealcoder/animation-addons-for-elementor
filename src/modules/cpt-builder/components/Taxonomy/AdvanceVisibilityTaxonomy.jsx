import { __ } from "@wordpress/i18n";
import SwitchLabelDesc from "../common/SwitchLabelDesc";

const AdvanceVisibilityTaxonomy = ({ taxonomyData, setTaxonomyData }) => {
  const UpdateData = (value, pKey) => {
    setTaxonomyData((prev) => ({
      ...prev,
      [pKey]: value,
    }));
  };

  return (
    <div>
      <div className="flex flex-col gap-7 py-8">
        <SwitchLabelDesc
          uniqId={"wcf-ct-show-in-ui-switch"}
          label={__("Show In UI", "animation-addons-for-elementor")}
          description={
            __("Items can be edited and managed in the admin dashboard.", "animation-addons-for-elementor")
          }
          value={taxonomyData.show_ui}
          valueChange={UpdateData}
          changeableValueName="show_ui"
        />
        {taxonomyData.show_ui && (
          <SwitchLabelDesc
            uniqId={"wcf-ct-show-in-admin-menu"}
            label={__("Show In Admin Menu", "animation-addons-for-elementor")}
            description={__("Admin editor navigation in the sidebar menu.", "animation-addons-for-elementor")}
            value={taxonomyData.show_in_menu}
            valueChange={UpdateData}
            changeableValueName="show_in_menu"
          />
        )}
      </div>
      <div className="flex flex-col gap-7 py-8 border-t">
        <SwitchLabelDesc
          uniqId={"wcf-ct-appearance-menus-support"}
          label={__("Appearance Menus Support", "animation-addons-for-elementor")}
          description={
            __("Allow items to be added to menus in the 'Appearance' > 'Menus' screen. Must be turned on in 'Screen options'.", "animation-addons-for-elementor")
          }
          value={taxonomyData.show_in_nav_menus}
          valueChange={UpdateData}
          changeableValueName="show_in_nav_menus"
        />
        <SwitchLabelDesc
          uniqId={"wcf-ct-tag-cloud"}
          label={__("Tag Cloud", "animation-addons-for-elementor")}
          description={__("List the taxonomy in the Tag Cloud Widget controls.", "animation-addons-for-elementor")}
          value={taxonomyData.show_tagcloud}
          valueChange={UpdateData}
          changeableValueName="show_tagcloud"
        />
        <SwitchLabelDesc
          uniqId={"wcf-ct-quick-edit"}
          label={__("Quick Edit", "animation-addons-for-elementor")}
          description={__("Show the taxonomy in the quick/bulk edit panel.", "animation-addons-for-elementor")}
          value={taxonomyData.show_in_quick_edit}
          valueChange={UpdateData}
          changeableValueName="show_in_quick_edit"
        />

        <SwitchLabelDesc
          uniqId={"wcf-ct-show-admin-column"}
          label={__("Show Admin Column", "animation-addons-for-elementor")}
          description={
            __("Display a column for the taxonomy on post type listing screens.", "animation-addons-for-elementor")
          }
          value={taxonomyData.show_admin_column}
          valueChange={UpdateData}
          changeableValueName="show_admin_column"
        />
      </div>
    </div>
  );
};

export default AdvanceVisibilityTaxonomy;
