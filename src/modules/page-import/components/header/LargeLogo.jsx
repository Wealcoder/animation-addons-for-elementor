import { __ } from "@wordpress/i18n";
import Logo from "../../../../../public/images/Logo-2.png";

const LargeLogo = () => {
  return (
    // Goes where the "Back to page" button goes.
    <a href={window.WCF_ADDONS_ADMIN?.page_url ?? "#"}>
      <img width={140} height={40} src={Logo} alt={__( "Back to page", "animation-addons-for-elementor" )} />
    </a>
  );
};

export default LargeLogo;
