import Logo from "../../../../../public/images/Logo.png";
import { __ } from "@wordpress/i18n";

const ShortLogo = () => {
  return (
    <a href={"#"}>
      <img width={40} height={40} src={Logo} alt={__("Logo", "animation-addons-for-elementor")} />
    </a>
  );
};

export default ShortLogo;
