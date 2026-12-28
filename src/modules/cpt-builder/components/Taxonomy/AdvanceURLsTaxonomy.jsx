import { __ } from "@wordpress/i18n";
import { useState } from "react";
import InputLabelDesc from "../common/InputLabelDesc";
import SelectLabelDesc from "../common/SelectLabelDesc";
import SwitchLabelDesc from "../common/SwitchLabelDesc";

const PermalinkReWriteItems = [
  {
    key: "taxonomy_default",
    name: __("Taxonomy Key (default)", "animation-addons-for-elementor"),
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
    key: "taxonomy_default",
    name: __("Taxonomy Key (default)", "animation-addons-for-elementor"),
  },
  {
    key: "custom_query_variable",
    name: __("Custom Query Variable", "animation-addons-for-elementor"),
  },
  {
    key: "no_query",
    name: __("No Query Variable Support", "animation-addons-for-elementor"),
  },
];

const AdvanceURLsTaxonomy = ({ taxonomyData, setTaxonomyData }) => {
  const [rewrite, setRewrite] = useState(
    taxonomyData.rewrite || {}
  );

  const updateRewrite = (value, pKey) => {
    const result = { ...rewrite, [pKey]: value };
    setRewrite(result);
    setTaxonomyData((prev) => ({
      ...prev,
      rewrite: result,
    }));
  };

  const updateData = (value, pKey) => {
    setTaxonomyData((prev) => ({
      ...prev,
      [pKey]: value,
    }));
  };

  return (
    <div>
      <div className="flex flex-col gap-7 py-8">
        <SelectLabelDesc
          uniqId={"wcf-ct-permalink-rewrite-select"}
          label={__("Permalink Rewrite", "animation-addons-for-elementor")}
          placeholder={__("Select", "animation-addons-for-elementor")}
          selectItems={PermalinkReWriteItems}
          value={
            rewrite["permalink_type"] ?? PermalinkReWriteItems[0].key
          }
          valueChange={updateRewrite}
          changeableValueName={`permalink_type`}
        />
        {rewrite.permalink_type === "custom_permalink" && (
          <InputLabelDesc
            uniqId={"wcf-ct-url-slug"}
            label={__("URL Slug", "animation-addons-for-elementor")}
            placeholder={""}
            description={__("Customize the slug used in the URL.", "animation-addons-for-elementor")}
            value={rewrite["slug"] ?? ""}
            valueChange={updateRewrite}
            changeableValueName="slug"
          />
        )}

        {rewrite.permalink_type !== "no_permalink" && (
          <SwitchLabelDesc
            uniqId={"wcf-ct-front-url-prefix-switch"}
            label={__("Front URL Prefix", "animation-addons-for-elementor")}
            description={
              __("Alters the permalink structure to add the `WP_Rewrite::$front` prefix to URLs.", "animation-addons-for-elementor")
            }
            value={rewrite["with_front"] ?? ""}
            valueChange={updateRewrite}
            changeableValueName="with_front"
          />
        )}

        {rewrite.permalink_type !== "no_permalink" && (
          <SwitchLabelDesc
            uniqId={"wcf-ct-hierarchical-switch"}
            label={__("Hierarchical", "animation-addons-for-elementor")}
            description={__("Parent-child terms in URLs for hierarchical taxonomies.", "animation-addons-for-elementor")}
            value={rewrite["hierarchical"] ?? ""}
            valueChange={updateRewrite}
            changeableValueName="hierarchical"
          />
        )}

      </div>

      <div className="flex flex-col gap-7 py-8 border-t border-border">
        <SwitchLabelDesc
          uniqId={"wcf-ct-publicly-queryable-switch"}
          label={__("Publicly Queryable", "animation-addons-for-elementor")}
          description={
            __("URLs for an item and items can be accessed with a query string.", "animation-addons-for-elementor")
          }
          value={taxonomyData.publicly_queryable}
          valueChange={updateData}
          changeableValueName="publicly_queryable"
        />
      </div>
      {taxonomyData.publicly_queryable && (
        <div className="flex flex-col gap-7 py-8 border-t border-border">
          <SelectLabelDesc
            uniqId={"wcf-ct-query-variable-support-select"}
            label={__("Query Variable Support", "animation-addons-for-elementor")}
            placeholder={__("Select", "animation-addons-for-elementor")}
            selectItems={QueryVariableItems}
            description={
              __("Items can be accessed using the non-pretty permalink, eg. {post_type}={post_slug}.", "animation-addons-for-elementor")
            }
            value={taxonomyData.query_var ?? QueryVariableItems[0].key}
            valueChange={updateData}
            changeableValueName={`query_var`}
          />

          {taxonomyData.query_var === "custom_query_variable" && (
            <InputLabelDesc
              uniqId={"wcf-ct-query-variable-support-variable"}
              label={__("Query Variable", "animation-addons-for-elementor")}
              placeholder={""}
              description={__("Customize the query variable name.", "animation-addons-for-elementor")}
              value={taxonomyData.query_var_data ?? ""}
              valueChange={updateData}
              changeableValueName="query_var_data"
            />
          )}
        </div>
      )}
    </div>
  );
};

export default AdvanceURLsTaxonomy;
