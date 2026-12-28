import { __ } from "@wordpress/i18n";
import { useState } from "react";
import InputLabelDesc from "../common/InputLabelDesc";
import SelectLabelDesc from "../common/SelectLabelDesc";
import SwitchLabelDesc from "../common/SwitchLabelDesc";

const PermalinkReWriteItems = [
  {
    key: "post_type_key",
    name: __("Post Type Key (default)", "animation-addons-for-elementor"),
  },
  {
    key: "custom_permalink",
    name: __("Custom Permalink", "animation-addons-for-elementor"),
  },
  {
    key: "no_permalink",
    name: __("No Permalink (prevent URL rewriting)", "animation-addons-for-elementor"),
  },
];

const QueryVariableItems = [
  {
    key: "post_type_key",
    name: __("Post Type Key (default)", "animation-addons-for-elementor"),
  },
  {
    key: "custom_query_variable",
    name: __("Custom Query Variable", "animation-addons-for-elementor"),
  },
  {
    key: "no_query_variable_support",
    name: __("No Query Variable Support", "animation-addons-for-elementor"),
  },
];

const AdvanceURLsPostType = ({ postTypeData, setPostTypeData }) => {
  const [postTypeRewrite, setPostTypeRewrite] = useState(
    postTypeData.rewrite || {}
  );

  const updatePostTypeRewrite = (value, pKey) => {
    const result = { ...postTypeRewrite, [pKey]: value };
    setPostTypeRewrite(result);
    setPostTypeData((prev) => ({
      ...prev,
      rewrite: result,
    }));
  };

  const updatePostTypeData = (value, pKey) => {
    setPostTypeData((prev) => ({
      ...prev,
      [pKey]: value,
    }));
  };

  return (
    <div>
      <div className="flex flex-col gap-7 py-8">
        <SelectLabelDesc
          uniqId={"wcf-cpt-permalink-rewrite-select"}
          label={__("Permalink Rewrite", "animation-addons-for-elementor")}
          placeholder={__("Select", "animation-addons-for-elementor")}
          selectItems={PermalinkReWriteItems}
          value={
            postTypeRewrite["permalink_type"] ?? PermalinkReWriteItems[0].key
          }
          valueChange={updatePostTypeRewrite}
          changeableValueName={`permalink_type`}
        />
        {postTypeRewrite.permalink_type === "custom_permalink" && (
          <InputLabelDesc
            uniqId={"wcf-cpt-url-slug"}
            label={__("URL Slug", "animation-addons-for-elementor")}
            placeholder={""}
            description={__("Customize the slug used in the URL.", "animation-addons-for-elementor")}
            value={postTypeRewrite["slug"] ?? ""}
            valueChange={updatePostTypeRewrite}
            changeableValueName="slug"
          />
        )}

        {postTypeRewrite.permalink_type !== "no_permalink" && (
          <SwitchLabelDesc
            uniqId={"wcf-cpt-front-url-prefix-switch"}
            label={__("Front URL Prefix", "animation-addons-for-elementor")}
            description={
              __("Alters the permalink structure to add the `WP_Rewrite::$front` prefix to URLs.", "animation-addons-for-elementor")
            }
            value={postTypeRewrite["with_front"] ?? ""}
            valueChange={updatePostTypeRewrite}
            changeableValueName="with_front"
          />
        )}

        {postTypeRewrite.permalink_type !== "no_permalink" && (
          <SwitchLabelDesc
            uniqId={"wcf-cpt-feed-url-switch"}
            label={__("Feed URL", "animation-addons-for-elementor")}
            description={__("RSS feed URL for the post type items.", "animation-addons-for-elementor")}
            value={postTypeRewrite["feeds"] ?? ""}
            valueChange={updatePostTypeRewrite}
            changeableValueName="feeds"
          />
        )}

        {postTypeRewrite.permalink_type !== "no_permalink" && (
          <SwitchLabelDesc
            uniqId={"wcf-cpt-pagination-switch"}
            label={__("Pagination", "animation-addons-for-elementor")}
            description={
              __("Pagination support for the items URLs such as the archives.", "animation-addons-for-elementor")
            }
            value={postTypeRewrite["pages"] ?? ""}
            valueChange={updatePostTypeRewrite}
            changeableValueName="pages"
          />
        )}
      </div>
      <div className="flex flex-col gap-7 py-8 border-t border-border">
        <SwitchLabelDesc
          uniqId={"wcf-cpt-archive-switch"}
          label={__("Archive", "animation-addons-for-elementor")}
          description={
            __("Has an item archive that can be customized with an archive template file in your theme.", "animation-addons-for-elementor")
          }
          value={postTypeData.has_archive}
          valueChange={updatePostTypeData}
          changeableValueName="has_archive"
        />
        {postTypeData.has_archive && (
          <InputLabelDesc
            uniqId={"wcf-cpt-archive-slug"}
            label={__("Archive Slug", "animation-addons-for-elementor")}
            placeholder={""}
            description={__("Custom slug for the Archive URL.", "animation-addons-for-elementor")}
            value={postTypeData.has_archive_slug ?? ""}
            valueChange={updatePostTypeData}
            changeableValueName="has_archive_slug"
          />
        )}
      </div>
      <div className="flex flex-col gap-7 py-8 border-t border-border">
        <SwitchLabelDesc
          uniqId={"wcf-cpt-publicly-queryable-switch"}
          label={__("Publicly Queryable", "animation-addons-for-elementor")}
          description={
            __("URLs for an item and items can be accessed with a query string.", "animation-addons-for-elementor")
          }
          value={postTypeData.publicly_queryable}
          valueChange={updatePostTypeData}
          changeableValueName="publicly_queryable"
        />
      </div>
      {postTypeData.publicly_queryable && (
        <div className="flex flex-col gap-7 py-8 border-t border-border">
          <SelectLabelDesc
            uniqId={"wcf-cpt-query-variable-support-select"}
            label={__("Query Variable Support", "animation-addons-for-elementor")}
            placeholder={__("Select", "animation-addons-for-elementor")}
            selectItems={QueryVariableItems}
            description={
              __("Items can be accessed using the non-pretty permalink, eg. {post_type}={post_slug}.", "animation-addons-for-elementor")
            }
            value={postTypeData.query_var ?? QueryVariableItems[0].key}
            valueChange={updatePostTypeData}
            changeableValueName={`query_var`}
          />

          {postTypeData.query_var === "custom_query_variable" && (
            <InputLabelDesc
              uniqId={"wcf-cpt-query-variable-support-variable"}
              label={__("Query Variable", "animation-addons-for-elementor")}
              placeholder={""}
              description={__("Customize the query variable name.", "animation-addons-for-elementor")}
              value={postTypeData.query_var_data ?? ""}
              valueChange={updatePostTypeData}
              changeableValueName="query_var_data"
            />
          )}
        </div>
      )}
    </div>
  );
};

export default AdvanceURLsPostType;
