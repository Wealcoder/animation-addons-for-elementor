import { __ } from "@wordpress/i18n";
import InputLabelDesc from "../common/InputLabelDesc";
import SwitchLabelDesc from "../common/SwitchLabelDesc";

const AdvancePermissionsPostType = ({ postTypeData, setPostTypeData }) => {
  const updatePostTypeData = (value, pKey) => {
    setPostTypeData((prev) => ({
      ...prev,
      [pKey]: value,
    }));
  };

  return (
    <div className="flex flex-col gap-7 py-8 max-w-[600px]">
      <SwitchLabelDesc
        uniqId={"wcf-cpt-rename-capabilities-switch"}
        label={__("Rename Capabilities", "animation-addons-for-elementor")}
        description={
          __("By default the capabilities of the post type will inherit the 'Post' capability names, eg. edit_post, delete_posts. Enable to use post type specific capabilities, eg. edit_{singular}, delete_{plural}.", "animation-addons-for-elementor")
        }
        value={postTypeData.capability}
        valueChange={updatePostTypeData}
        changeableValueName="capability"
      />
      {postTypeData.capability && (
        <>
          <InputLabelDesc
            uniqId={"wcf-cpt-singular-capability-name"}
            label={__("Singular Capability Name", "animation-addons-for-elementor")}
            placeholder={""}
            description={
              __("Choose another post type to base the capabilities for this post type.", "animation-addons-for-elementor")
            }
            value={postTypeData.capability_singular ?? ""}
            valueChange={updatePostTypeData}
            changeableValueName="capability_singular"
          />
          <InputLabelDesc
            uniqId={"wcf-cpt-plural-capability-name"}
            label={__("Plural Capability Name", "animation-addons-for-elementor")}
            placeholder={""}
            description={
              __("Optionally provide a plural to be used in capabilities.", "animation-addons-for-elementor")
            }
            value={postTypeData.capability_plural ?? ""}
            valueChange={updatePostTypeData}
            changeableValueName="capability_plural"
          />
        </>
      )}
      <SwitchLabelDesc
        uniqId={"wcf-cpt-can-export-switch"}
        label={__("Can Export", "animation-addons-for-elementor")}
        description={
          __("Allow the post type to be exported from 'Tools' > 'Export'.", "animation-addons-for-elementor")
        }
        value={postTypeData.can_export}
        valueChange={updatePostTypeData}
        changeableValueName="can_export"
      />
      <SwitchLabelDesc
        uniqId={"wcf-cpt-delete-with-user-switch"}
        label={__("Delete With User", "animation-addons-for-elementor")}
        description={__("Delete items by a user when that user is deleted.", "animation-addons-for-elementor")}
        value={postTypeData.delete_with_user}
        valueChange={updatePostTypeData}
        changeableValueName="delete_with_user"
      />
    </div>
  );
};

export default AdvancePermissionsPostType;
