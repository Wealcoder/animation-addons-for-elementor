import { __ } from "@wordpress/i18n";
import SwitchLabelDesc from "../common/SwitchLabelDesc";
import TextAreaDesc from "../common/TextAreaDesc";

const AdvanceGeneralTaxonomy = ({ taxonomyData, setTaxonomyData }) => {
  const updateTaxonomyData = (value, pKey) => {
    setTaxonomyData((prev) => ({
      ...prev,
      [pKey]: value,
    }));
  };

  return (
    <div>
      <div className="py-8 flex flex-col gap-5">
        <SwitchLabelDesc
          uniqId={"wcf-ct-sort-terms-switch"}
          label={__("Sort Terms", "animation-addons-for-elementor")}
          description={
            __("Whether terms in this taxonomy should be sorted in the order they are provided to `wp_set_object_terms()`.", "animation-addons-for-elementor")
          }
          value={taxonomyData.sort}
          valueChange={updateTaxonomyData}
          changeableValueName="sort"
        />
        <SwitchLabelDesc
          uniqId={"wcf-ct-default-term-switch"}
          label={__("Default Term", "animation-addons-for-elementor")}
          description={
            __("Create a term for the taxonomy that cannot be deleted. It will not be selected for posts by default.", "animation-addons-for-elementor")
          }
          value={taxonomyData.default_term}
          valueChange={updateTaxonomyData}
          changeableValueName="default_term"
        />
      </div>
      <div className="py-8 border-t">
        <TextAreaDesc
          uniqId={"wcf-ct-advanceConfig-description"}
          label={__("Description", "animation-addons-for-elementor")}
          placeholder={__("Enter Description", "animation-addons-for-elementor")}
          value={taxonomyData.description}
          valueChange={updateTaxonomyData}
          changeableValueName="description"
        />
      </div>
    </div>
  );
};

export default AdvanceGeneralTaxonomy;
