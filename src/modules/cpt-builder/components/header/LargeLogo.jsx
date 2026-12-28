import { __ } from "@wordpress/i18n";
import Logo from "../../../../../public/images/Logo-2.png";

const LargeLogo = () => {
  return (
    <a href={"#"}>
      <img width={140} height={40} src={Logo} alt={__("Logo", "animation-addons-for-elementor")} />
    </a>
  );
};

export default LargeLogo;
