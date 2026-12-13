type Example = { id: string; label: string; top: string; source: string };

export const examples: Example[] = [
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
  { id: 'shift_register', label: '8-bit shift register', top: 'shift_register', source: `// Shift left on each enabled clock edge.
module shift_register (
  input wire clk, reset, enable, serial_in,
  output reg [7:0] data
);
  always @(posedge clk) begin
    if (reset)
      data <= 8'b0;
    else if (enable)
      data <= {data[6:0], serial_in};
  end
endmodule
` },
  { id: 'alu', label: '4-bit arithmetic logic unit', top: 'alu4', source: `// A small combinational ALU: add, subtract, AND, or XOR.
module alu4 (
  input wire [3:0] a, b,
  input wire [1:0] operation,
  output reg [3:0] result,
  output wire zero
);
  always @* begin
    case (operation)
      2'b00: result = a + b;
      2'b01: result = a - b;
      2'b10: result = a & b;
      2'b11: result = a ^ b;
    endcase
  end
  assign zero = (result == 4'b0);
endmodule
` },
  { id: 'edge_detector', label: 'Rising-edge detector', top: 'edge_detector', source: `// Produce a one-clock pulse when signal_in rises.
module edge_detector (
  input wire clk, reset, signal_in,
  output wire pulse
);
  reg previous;
  always @(posedge clk) begin
    if (reset)
      previous <= 1'b0;
    else
      previous <= signal_in;
  end
  assign pulse = signal_in & ~previous;
endmodule
` },
  { id: 'dual_port_ram', label: 'Dual-port RAM (independent clocks)', top: 'dual_port_ram_asynchronous_behavioral', source: `// Dual-port RAM with independent clocks and registered read outputs.
// Each port is write-first on its own clock edge. Simultaneous writes
// to the same address have no defined priority; avoid that collision.
module dual_port_ram_asynchronous_behavioral #(
  parameter DATA_WIDTH = 8,
  parameter ADDR_WIDTH = 4,
  parameter MEM_DEPTH = 16
) (
  input wire clk_A,
  input wire clk_B,
  // Port A
  input wire we_A,
  input wire [ADDR_WIDTH-1:0] addr_A,
  input wire [DATA_WIDTH-1:0] data_in_A,
  output reg [DATA_WIDTH-1:0] data_out_A,
  // Port B
  input wire we_B,
  input wire [ADDR_WIDTH-1:0] addr_B,
  input wire [DATA_WIDTH-1:0] data_in_B,
  output reg [DATA_WIDTH-1:0] data_out_B
);
  reg [DATA_WIDTH-1:0] mem [0:MEM_DEPTH-1];

  always @(posedge clk_A) begin
    if (we_A) begin
      mem[addr_A] <= data_in_A;
      data_out_A <= data_in_A;
    end else begin
      data_out_A <= mem[addr_A];
    end
  end

  always @(posedge clk_B) begin
    if (we_B) begin
      mem[addr_B] <= data_in_B;
      data_out_B <= data_in_B;
    end else begin
      data_out_B <= mem[addr_B];
    end
  end
endmodule
` },
];
