export type Language = 'Verilog' | 'VHDL';
type Example = { id: string; label: string; top: string; source: string };

export const examples: Record<Language, Example[]> = {
 Verilog: [
  { id: 'half_adder', label: 'Half adder', top: 'half_adder', source: `// Adds two single bits.
module half_adder (
  input wire a,
  input wire b,
  output wire sum,
  output wire carry
);
  assign sum = a ^ b;
  assign carry = a & b;
endmodule
` },
  { id: 'full_adder', label: 'Full adder', top: 'full_adder', source: `// Adds two bits and a carry-in.
module full_adder (
  input wire a, b, carry_in,
  output wire sum, carry_out
);
  assign sum = a ^ b ^ carry_in;
  assign carry_out = (a & b) | (carry_in & (a ^ b));
endmodule
` },
  { id: 'mux2', label: '2-to-1 multiplexer', top: 'mux2', source: `// Selects one of two inputs.
module mux2 (
  input wire a, b, select,
  output wire y
);
  assign y = select ? b : a;
endmodule
` },
  { id: 'counter', label: '4-bit counter', top: 'counter', source: `// Counts on rising clock edges; reset is synchronous.
module counter (
  input wire clk, reset, enable,
  output reg [3:0] count
);
  always @(posedge clk) begin
    if (reset)
      count <= 4'b0000;
    else if (enable)
      count <= count + 1'b1;
  end
endmodule
` },
  { id: 'register', label: '4-bit register', top: 'register4', source: `// Stores four bits when enable is high.
module register4 (
  input wire clk, reset, enable,
  input wire [3:0] data_in,
  output reg [3:0] data_out
);
  always @(posedge clk) begin
    if (reset)
      data_out <= 4'b0000;
    else if (enable)
      data_out <= data_in;
  end
endmodule
` },
 ],
 VHDL: [
  { id: 'half_adder', label: 'Half adder', top: 'half_adder', source: `-- Adds two single bits.
library IEEE;
use IEEE.STD_LOGIC_1164.ALL;

entity half_adder is
  port (a, b : in std_logic;
        sum, carry : out std_logic);
end entity;

architecture rtl of half_adder is
begin
  sum <= a xor b;
  carry <= a and b;
end architecture;
` },
  { id: 'full_adder', label: 'Full adder', top: 'full_adder', source: `-- Adds two bits and a carry-in.
library IEEE;
use IEEE.STD_LOGIC_1164.ALL;

entity full_adder is
  port (a, b, carry_in : in std_logic;
        sum, carry_out : out std_logic);
end entity;

architecture rtl of full_adder is
begin
  sum <= a xor b xor carry_in;
  carry_out <= (a and b) or (carry_in and (a xor b));
end architecture;
` },
  { id: 'mux2', label: '2-to-1 multiplexer', top: 'mux2', source: `-- Selects one of two inputs.
library IEEE;
use IEEE.STD_LOGIC_1164.ALL;

entity mux2 is
  port (a, b, sel : in std_logic;
        y : out std_logic);
end entity;

architecture rtl of mux2 is
begin
  y <= b when sel = '1' else a;
end architecture;
` },
  { id: 'counter', label: '4-bit counter', top: 'counter', source: `-- Counts on rising clock edges; reset is synchronous.
library IEEE;
use IEEE.STD_LOGIC_1164.ALL;
use IEEE.NUMERIC_STD.ALL;

entity counter is
  port (clk, reset, enable : in std_logic;
        count : out unsigned(3 downto 0));
end entity;

architecture rtl of counter is
  signal value : unsigned(3 downto 0);
begin
  process (clk)
  begin
    if rising_edge(clk) then
      if reset = '1' then
        value <= (others => '0');
      elsif enable = '1' then
        value <= value + 1;
      end if;
    end if;
  end process;
  count <= value;
end architecture;
` },
  { id: 'register', label: '4-bit register', top: 'register4', source: `-- Stores four bits when enable is high.
library IEEE;
use IEEE.STD_LOGIC_1164.ALL;

entity register4 is
  port (clk, reset, enable : in std_logic;
        data_in : in std_logic_vector(3 downto 0);
        data_out : out std_logic_vector(3 downto 0));
end entity;

architecture rtl of register4 is
begin
  process (clk)
  begin
    if rising_edge(clk) then
      if reset = '1' then
        data_out <= (others => '0');
      elsif enable = '1' then
        data_out <= data_in;
      end if;
    end if;
  end process;
end architecture;
` },
 ],
};
