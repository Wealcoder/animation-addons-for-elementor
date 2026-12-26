import { __ } from "@wordpress/i18n";
import InputLabelDesc from "../common/InputLabelDesc";
import SwitchLabelDesc from "../common/SwitchLabelDesc";

const AdvanceVisibilityPostType = ({ postTypeData, setPostTypeData }) => {
  const updatePostTypeData = (value, pKey) => {
    setPostTypeData((prev) => ({
      ...prev,
      [pKey]: value,
    }));
  };

  return (
    <div>
      <div className="flex flex-col gap-7 py-8">
        <SwitchLabelDesc
          uniqId={"wcf-cpt-show-in-ui-switch"}
          label={__("Show In UI", "animation-addons-for-elementor")}
          description={
            __("Items can be edited and managed in the admin dashboard.", "animation-addons-for-elementor")
          }
          value={postTypeData.show_ui}
          valueChange={updatePostTypeData}
          changeableValueName="show_ui"
        />
        {postTypeData.show_ui && (
          <SwitchLabelDesc
            uniqId={"wcf-cpt-show-in-admin-menu"}
            label={__("Show In Admin Menu", "animation-addons-for-elementor")}
            description={__("Admin editor navigation in the sidebar menu.", "animation-addons-for-elementor")}
            value={postTypeData.show_in_menu}
            valueChange={updatePostTypeData}
            changeableValueName="show_in_menu"
          />
        )}

        {postTypeData.show_ui && postTypeData.show_in_menu && (
          <InputLabelDesc
            uniqId={"wcf-cpt-admin-menu-parent"}
            label={__("Admin Menu Parent", "animation-addons-for-elementor")}
            placeholder={"edit.php?post_type={parent_page}"}
            description={
              __("By default the post type will get a new top level item in the admin menu. If an existing top level item is supplied here, the post type will be added as a submenu item under it.", "animation-addons-for-elementor")
            }
            value={postTypeData.admin_menu_parent}
            valueChange={updatePostTypeData}
            changeableValueName="admin_menu_parent"
          />
        )}

        {postTypeData.show_ui && postTypeData.show_in_menu && (
          <InputLabelDesc
            uniqId={"wcf-cpt-menu-position"}
            label={__("Menu Position", "animation-addons-for-elementor")}
            placeholder={__("Enter Menu Position", "animation-addons-for-elementor")}
            description={
              __("The position in the sidebar menu in the admin dashboard.", "animation-addons-for-elementor")
            }
            value={postTypeData.menu_position}
            valueChange={updatePostTypeData}
            changeableValueName="menu_position"
          />
        )}

        {postTypeData.show_ui && postTypeData.show_in_menu && (
          <InputLabelDesc
            uniqId={"wcf-cpt-menu-icon"}
            label={__("Menu Icon", "animation-addons-for-elementor")}
            placeholder={__("Enter Menu Icon Class Name", "animation-addons-for-elementor")}
            value={postTypeData.menu_icon}
            valueChange={updatePostTypeData}
            changeableValueName="menu_icon"
          />
        )}

        {postTypeData.show_ui && (
          <InputLabelDesc
            uniqId={"wcf-cpt-custom-meta-box-callback"}
            label={__("Custom Meta Box Callback", "animation-addons-for-elementor")}
            placeholder={__("Enter Custom Meta Box Callback", "animation-addons-for-elementor")}
            description={
              __("A PHP function name to be called when setting up the meta boxes for the edit screen. For security, this callback will be executed in a special context without access to any superglobals like $_POST or $_GET.", "animation-addons-for-elementor")
            }
            value={postTypeData.register_meta_box_cb}
            valueChange={updatePostTypeData}
            changeableValueName="register_meta_box_cb"
          />
        )}
      </div>
      <div className="flex flex-col gap-7 py-8 border-t">
        {postTypeData.show_ui && (
          <SwitchLabelDesc
            uniqId={"wcf-cpt-show-in-admin-bar-switch"}
            label={__("Show In Admin Bar", "animation-addons-for-elementor")}
            description={
              __("Appears as an item in the 'New' menu in the admin bar.", "animation-addons-for-elementor")
            }
            value={postTypeData.show_in_admin_bar}
            valueChange={updatePostTypeData}
            changeableValueName="show_in_admin_bar"
          />
        )}
        <SwitchLabelDesc
          uniqId={"wcf-cpt-appearance-menus-support"}
          label={__("Appearance Menus Support", "animation-addons-for-elementor")}
          description={
            __("Allow items to be added to menus in the 'Appearance' > 'Menus' screen. Must be turned on in 'Screen options'.", "animation-addons-for-elementor")
          }
          value={postTypeData.show_in_nav_menus}
          valueChange={updatePostTypeData}
          changeableValueName="show_in_nav_menus"
        />
        <SwitchLabelDesc
          uniqId={"wcf-cpt-exclude-from-search"}
          label={__("Exclude From Search", "animation-addons-for-elementor")}
          description={
            __("Sets whether posts should be excluded from search results and taxonomy archive pages.", "animation-addons-for-elementor")
          }
          value={postTypeData.exclude_from_search}
          valueChange={updatePostTypeData}
          changeableValueName="exclude_from_search"
        />
      </div>
    </div>
  );
};

export default AdvanceVisibilityPostType;
